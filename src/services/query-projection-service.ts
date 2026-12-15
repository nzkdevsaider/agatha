import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import {
  type CivilDate,
  type PayCycleId,
  formatCivilDate,
  getCycleDateWindow,
  getPayCycleForDate,
  makeCivilDate,
  parsePayCycleId,
} from "../core/calendar";
import { computeCreditCardCycleInfo, estimateMonthlyInterestCents } from "../core/credit-card";
import {
  type CarryoverAllocationResult,
  type MaterializedObligation,
  type ObligationStatus,
  type RecurringTemplateInput,
  computeCarryoverAllocation,
  computeCycleSummary,
  materializeCycleObligations,
} from "../core/cycles";
import { buildRollingForecast, detectLeaks } from "../core/leaks";
import { type Cents, cents } from "../core/money";
import type { QueryTransactionsFilter } from "../core/schemas";
import type { AgathaDbHandle } from "../db/client";
import {
  accounts,
  carryoverRules,
  cycleObligations,
  mutationProposals,
  recurringTemplates,
  statementSnapshots,
  transactions,
} from "../db/schema";
import type { LedgerService } from "./ledger-service";

const MAX_AI_PAYLOAD_CHARS = 14_000;

export function enforcePayloadBudget<T>(payload: T): {
  data: T;
  truncated: boolean;
  estimatedTokens: number;
} {
  const json = JSON.stringify(payload);
  const estimatedTokens = Math.ceil(json.length / 4);
  if (json.length <= MAX_AI_PAYLOAD_CHARS) {
    return { data: payload, truncated: false, estimatedTokens };
  }
  return { data: payload, truncated: true, estimatedTokens };
}

export class QueryProjectionService {
  constructor(
    private readonly handle: AgathaDbHandle,
    private readonly ledgerService: LedgerService,
  ) {}

  private getTemplates(): RecurringTemplateInput[] {
    return this.handle.db
      .select()
      .from(recurringTemplates)
      .all()
      .map((r) => ({
        id: r.id,
        name: r.name,
        type: r.type as "RealExpense" | "Transfer",
        category: r.category,
        expectedCents: cents(r.expectedCents),
        assignedCycle: r.assignedCycle as "Q15" | "Q30",
        dueDay: r.dueDay,
        validFrom: r.validFrom as CivilDate,
        validTo: (r.validTo as CivilDate | null) ?? null,
        cadence: r.cadence as "semi_monthly" | "monthly" | "annual",
        dueMonth: r.dueMonth ?? null,
        isActive: r.isActive,
      }));
  }

  ensureCycleObligations(
    payCycleId: PayCycleId,
    today: CivilDate,
  ): Array<
    MaterializedObligation & {
      id: string;
      transactionId: string | null;
      receiptId: string | null;
      paidOn: string | null;
      accountId: string;
      counterpartyAccountId: string | null;
    }
  > {
    const templates = this.getTemplates();
    const rawTemplatesById = new Map(
      this.handle.db
        .select()
        .from(recurringTemplates)
        .all()
        .map((t) => [t.id, t]),
    );
    const materialized = materializeCycleObligations(templates, payCycleId, today);

    for (const item of materialized) {
      this.handle.db
        .insert(cycleObligations)
        .values({
          id: `ob-${crypto.randomUUID()}`,
          recurringTemplateId: item.templateId,
          payCycleId,
          expectedCents: item.expectedCents,
          actualCents: null,
          dueDate: item.dueDate,
          status: item.status,
          transactionId: null,
          receiptId: null,
          paidOn: null,
        })
        .onConflictDoNothing()
        .run();
    }

    const rows = this.handle.db
      .select()
      .from(cycleObligations)
      .where(eq(cycleObligations.payCycleId, payCycleId))
      .all();

    return rows.map((row) => {
      const tpl = rawTemplatesById.get(row.recurringTemplateId);
      let status = row.status as ObligationStatus;
      if (status === "Upcoming" && today >= row.dueDate) {
        status = "Due";
      }
      return {
        id: row.id,
        templateId: row.recurringTemplateId,
        payCycleId: row.payCycleId as PayCycleId,
        name: tpl?.name ?? row.recurringTemplateId,
        type: (tpl?.type ?? "RealExpense") as "RealExpense" | "Transfer",
        category: tpl?.category ?? "General",
        expectedCents: cents(row.expectedCents),
        actualCents: row.actualCents !== null ? cents(row.actualCents) : null,
        dueDate: row.dueDate as CivilDate,
        status,
        hasReceipt: row.receiptId !== null,
        transactionId: row.transactionId,
        receiptId: row.receiptId,
        paidOn: row.paidOn,
        accountId: tpl?.accountId ?? "acc-checking",
        counterpartyAccountId: tpl?.counterpartyAccountId ?? null,
      };
    });
  }

  private computeActiveCarryover(
    payCycleId: PayCycleId,
    today: CivilDate,
  ): CarryoverAllocationResult | null {
    const parsed = parsePayCycleId(payCycleId);
    const rules = this.handle.db.select().from(carryoverRules).all();
    const matching = rules.find(
      (r) => r.isActive && r.targetMonth === parsed.month && r.targetHalf === parsed.half,
    );
    if (!matching) return null;

    const cycleIncomeRows = this.handle.db
      .select()
      .from(transactions)
      .where(eq(transactions.payCycleId, payCycleId))
      .all()
      .filter((t) => t.type === "Income");

    const actualDeposit = cycleIncomeRows.reduce((acc, row) => acc + row.amountCents, 0);
    if (actualDeposit <= 0) return null;

    const releaseDate = makeCivilDate(parsed.year, parsed.month, matching.releaseDay);
    return computeCarryoverAllocation({
      payCycleId,
      today,
      actualDepositCents: cents(actualDeposit),
      expectedCurrentCycleNetCents: cents(matching.expectedCurrentCycleNetCents),
      expectedNextCycleReserveCents: cents(matching.expectedNextCycleReserveCents),
      releaseDate,
    });
  }

  getCycleSummary(params?: { payCycleId?: PayCycleId; today?: CivilDate; redactPii?: boolean }) {
    const today = params?.today ?? formatCivilDate(new Date());
    const payCycleId = params?.payCycleId ?? getPayCycleForDate(today);
    const redactPii = params?.redactPii ?? false;

    const balances = this.ledgerService.getAccountBalances();
    const accountRows = this.handle.db.select().from(accounts).all();
    const obligations = this.ensureCycleObligations(payCycleId, today);
    const carryover = this.computeActiveCarryover(payCycleId, today);
    const quarantinedCents = carryover?.quarantinedReserveCents ?? cents(0);

    const obligationTxIds = new Set(
      obligations.map((o) => o.transactionId).filter((id): id is string => id !== null),
    );
    const cycleTx = this.handle.db
      .select()
      .from(transactions)
      .where(eq(transactions.payCycleId, payCycleId))
      .all();

    let discretionarySpent = 0;
    for (const tx of cycleTx) {
      if (
        tx.type === "RealExpense" &&
        !obligationTxIds.has(tx.id) &&
        tx.accountId === "acc-checking"
      ) {
        discretionarySpent += Math.abs(tx.amountCents);
      }
    }

    const summary = computeCycleSummary({
      payCycleId,
      today,
      checkingBalanceCents: balances["acc-checking"] ?? cents(0),
      obligations,
      quarantinedCents,
      discretionarySpentCents: cents(discretionarySpent),
    });

    const latestSnap = this.handle.db
      .select()
      .from(statementSnapshots)
      .orderBy(desc(statementSnapshots.createdAt))
      .get();

    const leaks = detectLeaks({
      freeCashCents: summary.freeCashCents,
      statementDeltaCents: cents(latestSnap?.deltaCents ?? 0),
      obligations: obligations.map((o) => ({
        id: o.id,
        name: o.name,
        expectedCents: o.expectedCents,
        actualCents: o.actualCents,
        status: o.status,
        hasReceipt: o.hasReceipt,
      })),
    });

    const creditCardAccount = accountRows.find((a) => a.type === "CreditCard");
    const ccDebtMagnitude = creditCardAccount
      ? cents(Math.max(0, -(balances[creditCardAccount.id] ?? cents(0))))
      : cents(0);
    const creditCardInfo = creditCardAccount
      ? {
          accountId: creditCardAccount.id,
          debtCents: ccDebtMagnitude,
          estimatedMonthlyInterestCents: estimateMonthlyInterestCents(
            ccDebtMagnitude,
            creditCardAccount.monthlyInterestBps ?? 200,
          ),
          cycle: computeCreditCardCycleInfo({
            today,
            closingDay: creditCardAccount.closingDay ?? 17,
            dueDay: creditCardAccount.dueDay ?? 15,
            payDayOfMonth: 15,
          }),
        }
      : null;

    const formattedAccounts = accountRows.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      balanceCents: balances[a.id] ?? cents(0),
      provider: a.provider,
      bank: redactPii ? "[REDACTED]" : a.bank,
      last4: redactPii ? "****" : a.last4,
      dueDay: a.dueDay,
      closingDay: a.closingDay,
      monthlyInterestBps: a.monthlyInterestBps,
    }));

    const pendingProposals = this.handle.db
      .select()
      .from(mutationProposals)
      .where(eq(mutationProposals.status, "pending"))
      .all().length;

    return {
      today,
      payCycleId,
      window: getCycleDateWindow(payCycleId),
      ledgerRevision: this.ledgerService.getLedgerRevision(),
      summary,
      carryover,
      accounts: formattedAccounts,
      obligations,
      creditCard: creditCardInfo,
      leaks,
      pendingProposals,
    };
  }

  getProjection(params?: {
    startCycleId?: PayCycleId;
    cyclesCount?: number;
    today?: CivilDate;
    expectedNetIncomePerCycleCents?: Cents;
  }) {
    const today = params?.today ?? formatCivilDate(new Date());
    const startCycleId = params?.startCycleId ?? getPayCycleForDate(today);
    const cyclesCount = Math.min(Math.max(params?.cyclesCount ?? 6, 1), 24);
    const templates = this.getTemplates();
    const rows = buildRollingForecast({
      startCycleId,
      cyclesCount,
      today,
      expectedNetIncomePerCycleCents: params?.expectedNetIncomePerCycleCents ?? cents(53400),
      templates,
    });
    return {
      today,
      startCycleId,
      cyclesCount,
      rows,
    };
  }

  getLeakReport(params?: { payCycleId?: PayCycleId; today?: CivilDate }) {
    const cycle = this.getCycleSummary({
      payCycleId: params?.payCycleId,
      today: params?.today,
    });
    return {
      today: cycle.today,
      payCycleId: cycle.payCycleId,
      freeCashCents: cycle.summary.freeCashCents,
      leaks: cycle.leaks,
    };
  }

  queryTransactions(filter: QueryTransactionsFilter) {
    let rows = this.handle.db
      .select()
      .from(transactions)
      .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt))
      .all();

    if (filter.payCycleId) {
      rows = rows.filter((r) => r.payCycleId === filter.payCycleId);
    }
    if (filter.accountId) {
      rows = rows.filter((r) => r.accountId === filter.accountId);
    }
    if (filter.type) {
      rows = rows.filter((r) => r.type === filter.type);
    }

    const total = rows.length;
    const sliced = rows.slice(filter.offset, filter.offset + filter.limit);
    return {
      total,
      limit: filter.limit,
      offset: filter.offset,
      items: sliced,
    };
  }
}
