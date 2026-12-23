import crypto from "node:crypto";
import { type SQL, and, asc, desc, eq, gte, inArray, lt, lte, or, sql } from "drizzle-orm";
import {
  type CivilDate,
  type PayCycleId,
  formatCivilDate,
  getCycleDateWindow,
  getPayCycleForDate,
  makeCivilDate,
  parsePayCycleId,
  prevPayCycle,
} from "../core/calendar";
import { lastFourDigits } from "../core/credit-card";
import {
  computeCreditCardCycleInfo,
  estimateMonthlyInterestCents,
  projectedCardDebtCents,
} from "../core/credit-card";
import {
  type CarryoverAllocationResult,
  type MaterializedObligation,
  type ObligationStatus,
  type RecurringTemplateInput,
  computeCarryoverAllocation,
  computeCycleSummary,
  evaluateObligationDeadline,
  isObligationPaid,
  isUnpaidObligationStatus,
  materializeCycleObligations,
} from "../core/cycles";
import { notFound } from "../core/errors";
import { buildRollingForecast, detectLeaks } from "../core/leaks";
import { computeNetWorthByCycle } from "../core/ledger";
import { type Cents, cents, formatUsd, sumCents } from "../core/money";
import {
  NO_BANK_FILTER,
  type ObligationHistoryQuery,
  type QueryTransactionsFilter,
} from "../core/schemas";
import type { AgathaDbHandle } from "../db/client";
import { isEmptied } from "../db/emptied";
import {
  accounts,
  auditEvents,
  cards,
  carryoverRules,
  cycleObligations,
  mutationProposals,
  obligationTypes,
  recurringTemplates,
  statementSnapshots,
  transactions,
} from "../db/schema";
import { DEFAULT_SEED_CONFIG } from "../db/seed";
import type { LedgerService } from "./ledger-service";

export interface EnrichedObligation extends MaterializedObligation {
  id: string;
  transactionId: string | null;
  receiptId: string | null;
  paidOn: string | null;
  accountId: string;
  counterpartyAccountId: string | null;
  obligationTypeId: string;
  obligationTypeSlug: string;
  obligationTypeName: string;
  handlerKind: "standard" | "card" | "account";
  tentativeDismissed: boolean;
}

export interface VirtualTentativeMovement {
  kind: "virtual_obligation";
  id: string;
  obligationId: string;
  payCycleId: PayCycleId;
  source: "system_obligation";
  name: string;
  summary: string;
  type: "RealExpense" | "Transfer";
  category: string;
  expectedCents: Cents;
  dueDate: CivilDate;
  status: ObligationStatus;
  graceDaysRemaining: number | null;
  accountId: string;
  counterpartyAccountId: string | null;
  preview: {
    accountId: string;
    beforeBalanceCents: Cents;
    afterBalanceCents: Cents;
  };
}

const revertedIds = sql`(select r.reverses_id from transactions r where r.reverses_id is not null and r.id not in (select reverses_id from transactions where reverses_id is not null))`;
const notReverted = sql`${transactions.id} not in ${revertedIds}`;
const adjustmentNotReverted = sql`(${statementSnapshots.adjustmentTransactionId} is null or ${statementSnapshots.adjustmentTransactionId} not in ${revertedIds})`;

export class QueryProjectionService {
  constructor(
    private readonly handle: AgathaDbHandle,
    private readonly ledgerService: LedgerService,
    private readonly options: { expectedNetIncomePerCycleCents?: Cents } = {},
  ) {}

  private savingsAccountIds(): Set<string> {
    return new Set(
      this.handle.db
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.type, "Savings"))
        .all()
        .map((account) => account.id),
    );
  }

  private getTemplates(): RecurringTemplateInput[] {
    const savingsIds = this.savingsAccountIds();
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
        maxGraceDays: r.maxGraceDays ?? 0,
        validFrom: r.validFrom as CivilDate,
        validTo: (r.validTo as CivilDate | null) ?? null,
        cadence: r.cadence as "semi_monthly" | "monthly" | "annual",
        dueMonth: r.dueMonth ?? null,
        isActive: r.isActive,
        fundedSeparately: savingsIds.has(r.accountId),
      }));
  }

  private enrichObligationRow(
    row: typeof cycleObligations.$inferSelect,
    today: CivilDate,
    rawTemplatesById: Map<string, typeof recurringTemplates.$inferSelect>,
    typesById: Map<string, typeof obligationTypes.$inferSelect>,
    savingsIds: ReadonlySet<string>,
  ): EnrichedObligation {
    const tpl = rawTemplatesById.get(row.recurringTemplateId);
    const maxGraceDays = Math.max(0, Math.trunc(tpl?.maxGraceDays ?? 0));
    const isPaid = isObligationPaid(row);
    const evaluation = evaluateObligationDeadline({
      dueDate: row.dueDate as CivilDate,
      maxGraceDays,
      today,
      isPaid,
      hasReceipt: row.receiptId !== null,
      isReconciled: row.status === "Reconciled",
    });
    const resolvedTypeId = tpl?.obligationTypeId ?? "type-services";
    const obType = typesById.get(resolvedTypeId);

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
      maxGraceDays,
      graceDaysRemaining: evaluation.graceDaysRemaining,
      status: evaluation.status,
      hasReceipt: row.receiptId !== null,
      transactionId: row.transactionId,
      receiptId: row.receiptId,
      paidOn: row.paidOn,
      accountId: tpl?.accountId ?? "acc-checking",
      fundedSeparately: tpl ? savingsIds.has(tpl.accountId) : false,
      counterpartyAccountId: tpl?.counterpartyAccountId ?? null,
      obligationTypeId: obType?.id ?? "type-services",
      obligationTypeSlug: obType?.slug ?? "services",
      obligationTypeName: obType?.name ?? "Services",
      handlerKind: (obType?.handlerKind === "card" || obType?.handlerKind === "account"
        ? obType.handlerKind
        : "standard") as EnrichedObligation["handlerKind"],
      tentativeDismissed: Boolean(row.tentativeDismissed),
    };
  }

  ensureCycleObligations(payCycleId: PayCycleId, today: CivilDate): EnrichedObligation[] {
    const templates = this.getTemplates();
    const rawTemplatesById = new Map(
      this.handle.db
        .select()
        .from(recurringTemplates)
        .all()
        .map((t) => [t.id, t]),
    );
    const savingsIds = this.savingsAccountIds();
    const typesById = new Map(
      this.handle.db
        .select()
        .from(obligationTypes)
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
          tentativeDismissed: false,
        })
        .onConflictDoNothing()
        .run();
    }

    const rows = this.handle.db
      .select()
      .from(cycleObligations)
      .where(eq(cycleObligations.payCycleId, payCycleId))
      .all();

    return rows.map((row) =>
      this.enrichObligationRow(row, today, rawTemplatesById, typesById, savingsIds),
    );
  }

  getPendingPreviousObligations(
    currentPayCycleId: PayCycleId,
    today: CivilDate,
    limit = 50,
  ): { items: EnrichedObligation[]; totalCount: number; totalUnpaidCents: Cents } {
    const rawTemplatesById = new Map(
      this.handle.db
        .select()
        .from(recurringTemplates)
        .all()
        .map((t) => [t.id, t]),
    );
    const savingsIds = this.savingsAccountIds();
    const typesById = new Map(
      this.handle.db
        .select()
        .from(obligationTypes)
        .all()
        .map((t) => [t.id, t]),
    );
    const rows = this.handle.db
      .select()
      .from(cycleObligations)
      .where(lt(cycleObligations.payCycleId, currentPayCycleId))
      .orderBy(asc(cycleObligations.dueDate))
      .all();

    const unpaid = rows
      .map((row) => this.enrichObligationRow(row, today, rawTemplatesById, typesById, savingsIds))
      .filter((ob) => isUnpaidObligationStatus(ob.status) && ob.dueDate <= today);

    const totalUnpaidCents = cents(
      unpaid.reduce((sum, ob) => sum + (ob.fundedSeparately ? 0 : ob.expectedCents), 0),
    );
    return {
      items: unpaid.slice(0, limit),
      totalCount: unpaid.length,
      totalUnpaidCents,
    };
  }

  getObligationHistory(filter: ObligationHistoryQuery, today: CivilDate) {
    this.ensureCycleObligations(getPayCycleForDate(today), today);
    const rawTemplatesById = new Map(
      this.handle.db
        .select()
        .from(recurringTemplates)
        .all()
        .map((t) => [t.id, t]),
    );
    const savingsIds = this.savingsAccountIds();
    const typesById = new Map(
      this.handle.db
        .select()
        .from(obligationTypes)
        .all()
        .map((t) => [t.id, t]),
    );
    const conditions: SQL[] = [];
    if (filter.from) conditions.push(gte(cycleObligations.dueDate, filter.from));
    if (filter.to) conditions.push(lte(cycleObligations.dueDate, filter.to));
    if (filter.payCycleId) conditions.push(eq(cycleObligations.payCycleId, filter.payCycleId));
    if (filter.beforePayCycleId)
      conditions.push(lt(cycleObligations.payCycleId, filter.beforePayCycleId));
    const matching = this.handle.db
      .select()
      .from(cycleObligations)
      .where(and(...conditions))
      .orderBy(desc(cycleObligations.dueDate), desc(cycleObligations.id))
      .all()
      .map((row) => this.enrichObligationRow(row, today, rawTemplatesById, typesById, savingsIds))
      .filter((ob) => !filter.status || ob.status === filter.status);
    return {
      today,
      totalCount: matching.length,
      limit: filter.limit,
      offset: filter.offset,
      items: matching.slice(filter.offset, filter.offset + filter.limit),
    };
  }

  getPendingTentativeMovements(today: CivilDate, limit = 25): VirtualTentativeMovement[] {
    const rawTemplatesById = new Map(
      this.handle.db
        .select()
        .from(recurringTemplates)
        .all()
        .map((t) => [t.id, t]),
    );
    const savingsIds = this.savingsAccountIds();
    const typesById = new Map(
      this.handle.db
        .select()
        .from(obligationTypes)
        .all()
        .map((t) => [t.id, t]),
    );
    const balances = this.ledgerService.getAccountBalances();
    const rows = this.handle.db
      .select()
      .from(cycleObligations)
      .orderBy(asc(cycleObligations.dueDate))
      .all();

    const result: VirtualTentativeMovement[] = [];
    for (const row of rows) {
      if (row.tentativeDismissed) continue;
      const enriched = this.enrichObligationRow(
        row,
        today,
        rawTemplatesById,
        typesById,
        savingsIds,
      );
      if (!isUnpaidObligationStatus(enriched.status)) continue;
      if (enriched.dueDate > today) continue;

      const beforeBalance = balances[enriched.accountId] ?? cents(0);
      const afterBalance = cents(beforeBalance - enriched.expectedCents);

      result.push({
        kind: "virtual_obligation",
        id: `auto-ob-${enriched.id}`,
        obligationId: enriched.id,
        payCycleId: enriched.payCycleId,
        source: "system_obligation",
        name: enriched.name,
        summary: `${enriched.name} (${formatUsd(cents(enriched.expectedCents))})`,
        type: enriched.type,
        category: enriched.category,
        expectedCents: enriched.expectedCents,
        dueDate: enriched.dueDate,
        status: enriched.status,
        graceDaysRemaining: enriched.graceDaysRemaining,
        accountId: enriched.accountId,
        counterpartyAccountId: enriched.counterpartyAccountId,
        preview: {
          accountId: enriched.accountId,
          beforeBalanceCents: beforeBalance,
          afterBalanceCents: afterBalance,
        },
      });

      if (result.length >= limit) break;
    }

    return result;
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
      .where(and(eq(transactions.payCycleId, payCycleId), notReverted))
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

  getCycleSummary(params?: {
    payCycleId?: PayCycleId;
    today?: CivilDate;
    redactPii?: boolean;
    forAi?: boolean;
  }) {
    const today = params?.today ?? formatCivilDate(new Date());
    const payCycleId = params?.payCycleId ?? getPayCycleForDate(today);
    const redactPii = params?.redactPii ?? false;
    const forAi = params?.forAi ?? false;

    const balances = this.ledgerService.getAccountBalances();
    const accountRows = this.handle.db.select().from(accounts).all();
    const obligations = this.ensureCycleObligations(payCycleId, today);
    const previousPending = this.getPendingPreviousObligations(payCycleId, today, forAi ? 10 : 50);
    const carryover = this.computeActiveCarryover(payCycleId, today);
    const quarantinedCents = carryover?.quarantinedReserveCents ?? cents(0);

    const obligationTxIds = new Set(
      obligations.map((o) => o.transactionId).filter((id): id is string => id !== null),
    );
    const cycleTx = this.handle.db
      .select()
      .from(transactions)
      .where(and(eq(transactions.payCycleId, payCycleId), notReverted))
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
      priorCycleUnpaidCents: previousPending.totalUnpaidCents,
    });

    const creditCardAccounts = accountRows.filter((a) => a.type === "CreditCard");
    const statementDeltaCents = sumCents(
      creditCardAccounts.map((card) =>
        cents(
          this.handle.db
            .select()
            .from(statementSnapshots)
            .where(and(eq(statementSnapshots.accountId, card.id), adjustmentNotReverted))
            .orderBy(desc(statementSnapshots.createdAt))
            .get()?.deltaCents ?? 0,
        ),
      ),
    );

    const leaks = detectLeaks({
      freeCashCents: summary.freeCashCents,
      statementDeltaCents,
      obligations: obligations.map((o) => ({
        id: o.id,
        name: o.name,
        expectedCents: o.expectedCents,
        actualCents: o.actualCents,
        status: o.status,
        hasReceipt: o.hasReceipt,
      })),
    });

    const creditCards = creditCardAccounts.map((card) => {
      const debtCents = projectedCardDebtCents(balances[card.id] ?? cents(0));
      return {
        accountId: card.id,
        name: card.name,
        debtCents,
        estimatedMonthlyInterestCents: estimateMonthlyInterestCents(
          debtCents,
          card.monthlyInterestBps ?? 200,
        ),
        cycle: computeCreditCardCycleInfo({
          today,
          closingDay: card.closingDay ?? 17,
          dueDay: card.dueDay ?? 15,
        }),
      };
    });

    const creditLimits = new Map<string, number>();
    for (const card of this.handle.db.select().from(cards).all()) {
      if (card.kind !== "credit" || !card.isActive || card.creditLimitCents === null) continue;
      creditLimits.set(
        card.accountId,
        Math.max(creditLimits.get(card.accountId) ?? 0, card.creditLimitCents),
      );
    }

    const formattedAccounts = accountRows.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      balanceCents: balances[a.id] ?? cents(0),
      creditLimitCents: creditLimits.get(a.id) ?? null,
      provider: a.provider,
      bank: redactPii ? "[REDACTED]" : a.bank,
      accountNumber: redactPii ? "****" : forAi ? lastFourDigits(a.accountNumber) : a.accountNumber,
      dueDay: a.dueDay,
      closingDay: a.closingDay,
      monthlyInterestBps: a.monthlyInterestBps,
    }));

    const pendingProposals = this.handle.db
      .select()
      .from(mutationProposals)
      .where(eq(mutationProposals.status, "pending"))
      .all().length;
    const virtualTentativeCount = this.getPendingTentativeMovements(today, 25).length;

    return {
      today,
      payCycleId,
      window: getCycleDateWindow(payCycleId),
      ledgerRevision: this.ledgerService.getLedgerRevision(),
      summary,
      carryover,
      accounts: formattedAccounts,
      obligations,
      pendingPreviousObligations: previousPending.items,
      priorCycleUnpaidCount: previousPending.totalCount,
      creditCard: creditCards[0] ?? null,
      creditCards,
      leaks,
      pendingProposals,
      pendingTentativeCount: pendingProposals + virtualTentativeCount,
    };
  }

  getSpendingByCategory(payCycleId: PayCycleId): Array<{ category: string; amountCents: Cents }> {
    const spentCents = sql<number>`-sum(${transactions.amountCents})`;
    return this.handle.db
      .select({ category: transactions.category, amountCents: spentCents })
      .from(transactions)
      .where(
        and(
          eq(transactions.payCycleId, payCycleId),
          eq(transactions.type, "RealExpense"),
          notReverted,
        ),
      )
      .groupBy(transactions.category)
      .orderBy(desc(spentCents), asc(transactions.category))
      .all()
      .map((row) => ({ category: row.category, amountCents: cents(row.amountCents) }));
  }

  getNetWorthHistory(params: { payCycleId: PayCycleId; maxCycles: number }) {
    const entries = this.ledgerService.getAllLedgerEntries();
    const firstCycle = entries.reduce<PayCycleId>(
      (first, entry) => (entry.payCycleId < first ? entry.payCycleId : first),
      params.payCycleId,
    );
    const cycleIds = [params.payCycleId];
    while (cycleIds.length < params.maxCycles && (cycleIds[0] as PayCycleId) > firstCycle) {
      cycleIds.unshift(prevPayCycle(cycleIds[0] as PayCycleId));
    }
    const accountRows = this.handle.db.select().from(accounts).all();
    return computeNetWorthByCycle(
      accountRows.map((account) => ({
        id: account.id,
        type: account.type,
        openingBalanceCents: cents(account.openingBalanceCents),
      })),
      entries,
      cycleIds,
    );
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
      expectedNetIncomePerCycleCents:
        params?.expectedNetIncomePerCycleCents ??
        (isEmptied(this.handle)
          ? cents(0)
          : (this.options.expectedNetIncomePerCycleCents ??
            cents(DEFAULT_SEED_CONFIG.expectedBiweeklyNetCents))),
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

  private bankFilter(bank: string) {
    return bank === NO_BANK_FILTER
      ? sql`${transactions.accountId} in (select id from accounts where bank is null or trim(bank) = '')`
      : sql`${transactions.accountId} in (select id from accounts where trim(bank) = ${bank} collate nocase)`;
  }

  private amountFilter(query: string) {
    const match = /^\$?(\d+)(?:[.,](\d{0,2}))?$/.exec(query);
    if (!match) return undefined;
    const [, whole, fraction = ""] = match;
    const lowCents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    const highCents = lowCents + 10 ** (2 - fraction.length) - 1;
    return sql`abs(${transactions.amountCents}) between ${lowCents} and ${highCents}`;
  }

  queryTransactions(filter: QueryTransactionsFilter) {
    const pattern = filter.q ? `%${filter.q.replace(/[!%_]/g, "!$&")}%` : null;
    const amountMatch = filter.q ? this.amountFilter(filter.q) : undefined;
    const where = and(
      filter.payCycleId ? eq(transactions.payCycleId, filter.payCycleId) : undefined,
      filter.accountId ? eq(transactions.accountId, filter.accountId) : undefined,
      filter.type ? eq(transactions.type, filter.type) : undefined,
      filter.from ? gte(transactions.occurredOn, filter.from) : undefined,
      filter.to ? lte(transactions.occurredOn, filter.to) : undefined,
      filter.obligationTypeId
        ? eq(transactions.obligationTypeId, filter.obligationTypeId)
        : undefined,
      filter.cardId ? eq(transactions.cardId, filter.cardId) : undefined,
      filter.subscriptionId ? eq(transactions.subscriptionId, filter.subscriptionId) : undefined,
      filter.category
        ? sql`${transactions.category} = ${filter.category} collate nocase`
        : undefined,
      filter.bank ? this.bankFilter(filter.bank) : undefined,
      pattern
        ? or(
            sql`${transactions.description} like ${pattern} escape '!'`,
            sql`${transactions.category} like ${pattern} escape '!'`,
            amountMatch,
          )
        : undefined,
    );

    const total =
      this.handle.db.select({ count: sql<number>`count(*)` }).from(transactions).where(where).get()
        ?.count ?? 0;
    const items = this.handle.db
      .select()
      .from(transactions)
      .where(where)
      .orderBy(
        ...(filter.sort === "recorded"
          ? [desc(transactions.createdAt), desc(transactions.occurredOn)]
          : [desc(transactions.occurredOn), desc(transactions.createdAt)]),
      )
      .limit(filter.limit)
      .offset(filter.offset)
      .all();
    return {
      total,
      limit: filter.limit,
      offset: filter.offset,
      items,
    };
  }

  getTransactionDetail(id: string) {
    const transaction = this.handle.db
      .select()
      .from(transactions)
      .where(eq(transactions.id, id))
      .get();
    if (!transaction) throw notFound("TRANSACTION_NOT_FOUND", `Transaction not found: ${id}`);
    const legs = transaction.transferGroupId
      ? this.handle.db
          .select()
          .from(transactions)
          .where(eq(transactions.transferGroupId, transaction.transferGroupId))
          .all()
      : [transaction];
    const legIds = legs.map((leg) => leg.id);
    const proposal =
      this.handle.db
        .select({
          id: mutationProposals.id,
          source: mutationProposals.source,
          modelId: mutationProposals.modelId,
          summary: mutationProposals.summary,
        })
        .from(mutationProposals)
        .where(inArray(mutationProposals.committedTransactionId, legIds))
        .get() ?? null;
    const commitAudit = this.handle.db
      .select({ actor: auditEvents.actor })
      .from(auditEvents)
      .where(and(eq(auditEvents.entityType, "transaction"), inArray(auditEvents.entityId, legIds)))
      .get();
    const proposalActor = proposal ? `${proposal.source}:${proposal.modelId ?? "unknown"}` : null;
    return {
      transaction,
      legs,
      origin: { actor: commitAudit?.actor ?? proposalActor, proposal },
    };
  }
}
