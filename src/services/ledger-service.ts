import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import {
  type CivilDate,
  type PayCycleId,
  formatCivilDate,
  getPayCycleForDate,
} from "../core/calendar";
import { computeReconciliationDelta, projectedCardDebtCents } from "../core/credit-card";
import { isObligationPaid } from "../core/cycles";
import { conflict, notFound } from "../core/errors";
import {
  type LedgerEntryInput,
  type TransactionType,
  assertLedgerInvariants,
  computeAccountBalances,
  computeTransactionLegs,
} from "../core/ledger";
import { type Cents, cents } from "../core/money";
import type {
  CreateTransactionInput,
  PayObligationInput,
  ReconcileCreditCardInput,
} from "../core/schemas";
import type { AgathaDbHandle } from "../db/client";
import {
  accounts,
  auditEvents,
  cards,
  cycleObligations,
  ledgerMeta,
  receiptAssets,
  recurringTemplates,
  statementSnapshots,
  subscriptions,
  transactions,
} from "../db/schema";
import { ensureCategory } from "./category-service";
import { sealCommit } from "./commit-log";

export interface CommitResult {
  transactionId: string;
  ledgerRevision: number;
  beforeBalances: Record<string, Cents>;
  afterBalances: Record<string, Cents>;
}

export interface TransactionLinks {
  obligationTypeId: string | null;
  cardId: string | null;
  subscriptionId: string | null;
}

export interface ReverseTransactionOptions {
  operationId?: string;
  occurredOn: CreateTransactionInput["occurredOn"];
  descriptionPrefix: string;
  actor: string;
  payCycleId?: PayCycleId;
  asReconciliation?: boolean;
}

export interface UnpayResult {
  reversedTransactionId: string | null;
  ledgerRevision: number;
  beforeBalances: Record<string, Cents>;
  afterBalances: Record<string, Cents>;
}

export const newOperationId = () => `op-${crypto.randomUUID()}`;

export class LedgerService {
  constructor(private readonly handle: AgathaDbHandle) {}

  getLedgerRevision(): number {
    const row = this.handle.db.select().from(ledgerMeta).where(eq(ledgerMeta.id, 1)).get();
    return row?.revision ?? 0;
  }

  getAllLedgerEntries(): LedgerEntryInput[] {
    return this.handle.db
      .select()
      .from(transactions)
      .all()
      .map((row) => ({
        id: row.id,
        accountId: row.accountId,
        type: row.type as TransactionType,
        amountCents: cents(row.amountCents),
        occurredOn: row.occurredOn as CivilDate,
        postedOn: row.postedOn as CivilDate,
        payCycleId: row.payCycleId as PayCycleId,
        transferGroupId: row.transferGroupId,
      }));
  }

  getAccountBalances(): Record<string, Cents> {
    const accRows = this.handle.db.select().from(accounts).all();
    const opening: Record<string, Cents> = {};
    for (const acc of accRows) {
      opening[acc.id] = cents(acc.openingBalanceCents);
    }
    return computeAccountBalances(opening, this.getAllLedgerEntries());
  }

  commitTransaction(input: CreateTransactionInput, actor = "user"): CommitResult {
    const tx = this.handle.sqlite.transaction(() => {
      return this.commitTransactionInTx(input, actor);
    });
    return tx.immediate();
  }

  commitTransactionInTx(
    input: CreateTransactionInput,
    actor: string,
    linksOverride?: TransactionLinks,
    operationId = newOperationId(),
    origin: { reversesId?: string; replacesId?: string } = {},
  ): CommitResult {
    const beforeBalances = this.getAccountBalances();
    const now = new Date().toISOString();
    const occurredOn = input.occurredOn as CivilDate;
    const postedOn = (input.postedOn ?? input.occurredOn) as CivilDate;
    const payCycleId = (input.payCycleId ?? getPayCycleForDate(occurredOn)) as PayCycleId;
    const primaryId = `tx-${crypto.randomUUID()}`;

    const legs = computeTransactionLegs(input);
    const transferGroupId = legs.length > 1 ? `tgrp-${crypto.randomUUID()}` : null;
    const links = linksOverride ?? this.resolveTransactionLinks(input);
    const category = ensureCategory(this.handle, input.category).name;
    this.handle.db
      .insert(transactions)
      .values(
        legs.map((leg, index) => ({
          id: index === 0 ? primaryId : `tx-${crypto.randomUUID()}`,
          accountId: leg.accountId,
          type: input.type,
          amountCents: leg.amountCents,
          category,
          description: input.description,
          occurredOn,
          postedOn,
          payCycleId,
          transferGroupId,
          operationId,
          ...origin,
          receiptId: input.receiptId ?? null,
          externalFitId: index === 0 ? (input.externalFitId ?? null) : null,
          ...links,
          createdAt: now,
        })),
      )
      .run();

    const allEntries = this.getAllLedgerEntries();
    assertLedgerInvariants(allEntries);
    const afterBalances = this.getAccountBalances();
    const nextRevision = this.getLedgerRevision() + 1;

    this.handle.db
      .update(ledgerMeta)
      .set({ revision: nextRevision, updatedAt: now })
      .where(eq(ledgerMeta.id, 1))
      .run();

    this.handle.db
      .insert(auditEvents)
      .values({
        traceId: `tr-${crypto.randomUUID()}`,
        actor,
        action: `commit:${input.type}`,
        entityType: "transaction",
        entityId: primaryId,
        ledgerRevision: nextRevision,
        beforeBalancesJson: JSON.stringify(beforeBalances),
        afterBalancesJson: JSON.stringify(afterBalances),
        invariantCheckPassed: true,
        createdAt: now,
      })
      .run();
    sealCommit(this.handle, operationId);

    return {
      transactionId: primaryId,
      ledgerRevision: nextRevision,
      beforeBalances,
      afterBalances,
    };
  }

  private resolveTransactionLinks(input: CreateTransactionInput) {
    const template = input.obligationId
      ? this.handle.db
          .select({
            obligationTypeId: recurringTemplates.obligationTypeId,
            cardId: recurringTemplates.cardId,
            subscriptionId: subscriptions.id,
          })
          .from(cycleObligations)
          .innerJoin(
            recurringTemplates,
            eq(recurringTemplates.id, cycleObligations.recurringTemplateId),
          )
          .leftJoin(subscriptions, eq(subscriptions.recurringTemplateId, recurringTemplates.id))
          .where(eq(cycleObligations.id, input.obligationId))
          .get()
      : undefined;
    const accountIds = [input.accountId, input.counterpartyAccountId].filter((id): id is string =>
      Boolean(id),
    );
    const creditCard = this.handle.db
      .select({ id: cards.id })
      .from(cards)
      .where(and(eq(cards.kind, "credit"), inArray(cards.accountId, accountIds)))
      .get();
    const cardId = template?.cardId ?? creditCard?.id ?? null;
    return {
      obligationTypeId: template?.obligationTypeId ?? (cardId ? "type-cards" : null),
      cardId,
      subscriptionId: template?.subscriptionId ?? null,
    };
  }

  reverseTransactionInTx(transactionId: string, options: ReverseTransactionOptions): boolean {
    const original = this.handle.db
      .select()
      .from(transactions)
      .where(eq(transactions.id, transactionId))
      .get();
    if (!original) return false;
    const operationId = options.operationId ?? newOperationId();
    const legs = original.transferGroupId
      ? this.handle.db
          .select()
          .from(transactions)
          .where(eq(transactions.transferGroupId, original.transferGroupId))
          .all()
      : [original];
    for (const leg of legs) {
      this.commitTransactionInTx(
        {
          accountId: leg.accountId,
          type: "ReconciliationAdjustment",
          amountCents: -leg.amountCents,
          category: options.asReconciliation ? "Reconciliation" : leg.category,
          description: `${options.descriptionPrefix}: ${leg.description}`,
          occurredOn: options.occurredOn,
          payCycleId: options.payCycleId,
        },
        options.actor,
        options.asReconciliation
          ? undefined
          : {
              obligationTypeId: leg.obligationTypeId,
              cardId: leg.cardId,
              subscriptionId: leg.subscriptionId,
            },
        operationId,
        { reversesId: leg.id },
      );
    }
    return true;
  }

  private getObligationOrThrow(obligationId: string) {
    const ob = this.handle.db
      .select()
      .from(cycleObligations)
      .where(eq(cycleObligations.id, obligationId))
      .get();
    if (!ob) {
      throw notFound("OBLIGATION_NOT_FOUND", `Obligation not found: ${obligationId}`);
    }
    return ob;
  }

  unpayObligation(obligationId: string, actor = "user"): UnpayResult {
    const tx = this.handle.sqlite.transaction(() => {
      return this.unpayObligationInTx(obligationId, actor);
    });
    return tx.immediate();
  }

  private sealObligationChange(operationId: string, before: typeof cycleObligations.$inferSelect) {
    const { actualCents, status, transactionId, receiptId, paidOn, tentativeDismissed } = before;
    sealCommit(this.handle, operationId, {
      obligationId: before.id,
      obligationBefore: JSON.stringify({
        actualCents,
        status,
        transactionId,
        receiptId,
        paidOn,
        tentativeDismissed,
      }),
    });
  }

  unpayObligationInTx(
    obligationId: string,
    actor: string,
    operationId = newOperationId(),
  ): UnpayResult {
    const ob = this.getObligationOrThrow(obligationId);
    if (!isObligationPaid(ob)) {
      throw conflict("OBLIGATION_NOT_PAID", "Obligation has not been paid");
    }
    const beforeBalances = this.getAccountBalances();
    if (ob.transactionId) {
      this.reverseTransactionInTx(ob.transactionId, {
        occurredOn: formatCivilDate(new Date()),
        descriptionPrefix: "Payment reversal",
        actor,
        operationId,
        payCycleId: ob.payCycleId as PayCycleId,
      });
    }
    this.handle.db
      .update(cycleObligations)
      .set({
        actualCents: null,
        status: "Upcoming",
        transactionId: null,
        receiptId: null,
        paidOn: null,
        tentativeDismissed: false,
      })
      .where(eq(cycleObligations.id, obligationId))
      .run();
    if (ob.transactionId) this.sealObligationChange(operationId, ob);
    return {
      reversedTransactionId: ob.transactionId,
      ledgerRevision: this.getLedgerRevision(),
      beforeBalances,
      afterBalances: this.getAccountBalances(),
    };
  }

  attachObligationReceipt(obligationId: string, receiptId: string): void {
    const tx = this.handle.sqlite.transaction(() => {
      const ob = this.getObligationOrThrow(obligationId);
      if (!isObligationPaid(ob)) {
        throw conflict("OBLIGATION_NOT_PAID", "Obligation has not been paid");
      }
      const receipt = this.handle.db
        .select({ id: receiptAssets.id })
        .from(receiptAssets)
        .where(eq(receiptAssets.id, receiptId))
        .get();
      if (!receipt) {
        throw notFound("RECEIPT_NOT_FOUND", `Receipt not found: ${receiptId}`);
      }
      this.handle.db
        .update(cycleObligations)
        .set({ receiptId, status: ob.status === "Reconciled" ? "Reconciled" : "PaidWithProof" })
        .where(eq(cycleObligations.id, obligationId))
        .run();
      if (ob.transactionId) {
        this.handle.db
          .update(transactions)
          .set({ receiptId })
          .where(eq(transactions.id, ob.transactionId))
          .run();
      }
    });
    tx.immediate();
  }

  payObligation(obligationId: string, input: PayObligationInput, actor = "user"): CommitResult {
    const tx = this.handle.sqlite.transaction(() => {
      return this.payObligationInTx(obligationId, input, actor);
    });
    return tx.immediate();
  }

  payObligationInTx(obligationId: string, input: PayObligationInput, actor: string): CommitResult {
    const ob = this.getObligationOrThrow(obligationId);
    if (isObligationPaid(ob)) {
      throw conflict("OBLIGATION_ALREADY_PAID", "Obligation has already been paid");
    }
    const tpl = this.handle.db
      .select()
      .from(recurringTemplates)
      .where(eq(recurringTemplates.id, ob.recurringTemplateId))
      .get();
    if (!tpl) {
      throw notFound("TEMPLATE_NOT_FOUND", `Template not found for obligation: ${obligationId}`);
    }

    const operationId = newOperationId();
    const commitRes = this.commitTransactionInTx(
      {
        accountId: input.accountId,
        counterpartyAccountId:
          tpl.type === "Transfer"
            ? (input.counterpartyAccountId ?? tpl.counterpartyAccountId ?? undefined)
            : undefined,
        type: tpl.type as "RealExpense" | "Transfer",
        amountCents: input.actualCents,
        category: tpl.category,
        description: input.notes ? `${tpl.name} — ${input.notes}` : tpl.name,
        occurredOn: input.paidOn,
        postedOn: input.paidOn,
        payCycleId: ob.payCycleId,
        receiptId: input.receiptId,
        obligationId,
      },
      actor,
      undefined,
      operationId,
    );

    const status = input.receiptId ? "PaidWithProof" : "PaidUnverified";
    this.handle.db
      .update(cycleObligations)
      .set({
        actualCents: input.actualCents,
        status,
        transactionId: commitRes.transactionId,
        receiptId: input.receiptId ?? ob.receiptId,
        paidOn: input.paidOn,
      })
      .where(eq(cycleObligations.id, obligationId))
      .run();
    this.sealObligationChange(operationId, ob);

    return commitRes;
  }

  reconcileCreditCard(
    input: ReconcileCreditCardInput,
    actor = "user",
  ): {
    snapshotId: string;
    deltaCents: Cents;
    ledgerRevision: number;
    transactionId: string | null;
  } {
    const tx = this.handle.sqlite.transaction(() => {
      return this.reconcileCreditCardInTx(input, actor);
    });
    return tx.immediate();
  }

  reconcileCreditCardInTx(
    input: ReconcileCreditCardInput,
    actor: string,
  ): {
    snapshotId: string;
    deltaCents: Cents;
    ledgerRevision: number;
    transactionId: string | null;
  } {
    const balances = this.getAccountBalances();
    const currentAccountBalance = balances[input.accountId] ?? cents(0);
    // Credit card debt is stored as a negative balance; magnitude is -balance.
    const projectedDebtCents = projectedCardDebtCents(currentAccountBalance);
    const deltaCents = computeReconciliationDelta(
      projectedDebtCents,
      cents(input.actualStatementDebtCents),
    );

    const operationId = newOperationId();
    let adjustmentTxId: string | null = null;
    let revision = this.getLedgerRevision();

    if (deltaCents !== 0) {
      // Positive delta means actual debt is higher -> subtract deltaCents from credit card balance
      const res = this.commitTransactionInTx(
        {
          accountId: input.accountId,
          type: "ReconciliationAdjustment",
          amountCents: -deltaCents,
          category: "InterestAndFees",
          description: input.notes
            ? `Statement reconciliation (${input.statementClosingDate}): ${input.notes}`
            : `Statement reconciliation (${input.statementClosingDate})`,
          occurredOn: input.statementClosingDate,
          postedOn: input.statementClosingDate,
        },
        actor,
        undefined,
        operationId,
      );
      adjustmentTxId = res.transactionId;
      revision = res.ledgerRevision;
    }

    const snapshotId = `snap-${crypto.randomUUID()}`;
    this.handle.db
      .insert(statementSnapshots)
      .values({
        id: snapshotId,
        accountId: input.accountId,
        statementClosingDate: input.statementClosingDate,
        projectedDebtCents,
        actualStatementDebtCents: input.actualStatementDebtCents,
        deltaCents,
        adjustmentTransactionId: adjustmentTxId,
        notes: input.notes ?? null,
        createdAt: new Date().toISOString(),
      })
      .run();
    sealCommit(this.handle, operationId, { snapshotId });

    return {
      snapshotId,
      deltaCents,
      ledgerRevision: revision,
      transactionId: adjustmentTxId,
    };
  }
}
