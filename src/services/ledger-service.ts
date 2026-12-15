import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { type CivilDate, type PayCycleId, getPayCycleForDate } from "../core/calendar";
import { computeReconciliationDelta } from "../core/credit-card";
import { conflict, invalid, notFound } from "../core/errors";
import {
  type LedgerEntryInput,
  type TransactionType,
  assertLedgerInvariants,
  computeAccountBalances,
  validateTransferLegs,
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
  cycleObligations,
  ledgerMeta,
  recurringTemplates,
  statementSnapshots,
  transactions,
} from "../db/schema";

export interface CommitResult {
  transactionId: string;
  ledgerRevision: number;
  beforeBalances: Record<string, Cents>;
  afterBalances: Record<string, Cents>;
}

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

  commitTransactionInTx(input: CreateTransactionInput, actor: string): CommitResult {
    const beforeBalances = this.getAccountBalances();
    const now = new Date().toISOString();
    const occurredOn = input.occurredOn as CivilDate;
    const postedOn = (input.postedOn ?? input.occurredOn) as CivilDate;
    const payCycleId = (input.payCycleId ?? getPayCycleForDate(occurredOn)) as PayCycleId;
    const primaryId = `tx-${crypto.randomUUID()}`;

    if (input.type === "Transfer") {
      if (!input.counterpartyAccountId) {
        throw invalid("TRANSFER_COUNTERPARTY_REQUIRED", "Transfer requires counterpartyAccountId");
      }
      if (input.counterpartyAccountId === input.accountId) {
        throw invalid("TRANSFER_SAME_ACCOUNT", "Transfer accounts must be distinct");
      }
      const absAmount = Math.abs(input.amountCents);
      const debit = cents(-absAmount);
      const credit = cents(absAmount);
      validateTransferLegs([
        { accountId: input.accountId, amountCents: debit },
        { accountId: input.counterpartyAccountId, amountCents: credit },
      ]);

      const groupId = `tgrp-${crypto.randomUUID()}`;
      this.handle.db
        .insert(transactions)
        .values([
          {
            id: primaryId,
            accountId: input.accountId,
            type: "Transfer",
            amountCents: debit,
            category: input.category,
            description: input.description,
            occurredOn,
            postedOn,
            payCycleId,
            transferGroupId: groupId,
            receiptId: input.receiptId ?? null,
            externalFitId: input.externalFitId ?? null,
            createdAt: now,
          },
          {
            id: `tx-${crypto.randomUUID()}`,
            accountId: input.counterpartyAccountId,
            type: "Transfer",
            amountCents: credit,
            category: input.category,
            description: input.description,
            occurredOn,
            postedOn,
            payCycleId,
            transferGroupId: groupId,
            receiptId: input.receiptId ?? null,
            externalFitId: null,
            createdAt: now,
          },
        ])
        .run();
    } else {
      let signedCents = input.amountCents;
      if (input.type === "RealExpense" && signedCents > 0) {
        signedCents = -signedCents;
      } else if (input.type === "Income" && signedCents < 0) {
        signedCents = Math.abs(signedCents);
      }

      this.handle.db
        .insert(transactions)
        .values({
          id: primaryId,
          accountId: input.accountId,
          type: input.type,
          amountCents: signedCents,
          category: input.category,
          description: input.description,
          occurredOn,
          postedOn,
          payCycleId,
          transferGroupId: null,
          receiptId: input.receiptId ?? null,
          externalFitId: input.externalFitId ?? null,
          createdAt: now,
        })
        .run();
    }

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
        ledgerRevision: nextRevision,
        beforeBalancesJson: JSON.stringify(beforeBalances),
        afterBalancesJson: JSON.stringify(afterBalances),
        invariantCheckPassed: true,
        createdAt: now,
      })
      .run();

    return {
      transactionId: primaryId,
      ledgerRevision: nextRevision,
      beforeBalances,
      afterBalances,
    };
  }

  payObligation(obligationId: string, input: PayObligationInput, actor = "user"): CommitResult {
    const tx = this.handle.sqlite.transaction(() => {
      return this.payObligationInTx(obligationId, input, actor);
    });
    return tx.immediate();
  }

  payObligationInTx(obligationId: string, input: PayObligationInput, actor: string): CommitResult {
    const ob = this.handle.db
      .select()
      .from(cycleObligations)
      .where(eq(cycleObligations.id, obligationId))
      .get();
    if (!ob) {
      throw notFound("OBLIGATION_NOT_FOUND", `Obligation not found: ${obligationId}`);
    }
    if (
      ob.transactionId !== null ||
      ob.status === "PaidUnverified" ||
      ob.status === "PaidWithProof" ||
      ob.status === "Reconciled"
    ) {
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
    const projectedDebtCents = cents(Math.max(0, -currentAccountBalance));
    const deltaCents = computeReconciliationDelta(
      projectedDebtCents,
      cents(input.actualStatementDebtCents),
    );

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

    return {
      snapshotId,
      deltaCents,
      ledgerRevision: revision,
      transactionId: adjustmentTxId,
    };
  }
}
