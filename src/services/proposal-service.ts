import crypto from "node:crypto";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import type { CivilDate } from "../core/calendar";
import { assertStorableAccountNumber, lastFourDigits } from "../core/credit-card";
import { computeReconciliationDelta, projectedCardDebtCents } from "../core/credit-card";
import { DomainError, conflict, notFound } from "../core/errors";
import { computeTransactionLegs } from "../core/ledger";
import { type Cents, cents, formatMoney } from "../core/money";
import {
  type CreateProposalInput,
  type MobileCaptureInput,
  type ProposalPayload,
  ProposalPayloadSchema,
  type UpdateAccountsInput,
} from "../core/schemas";
import type { AgathaDbHandle } from "../db/client";
import {
  accounts,
  banks,
  categories,
  cycleObligations,
  mutationProposals,
  recurringTemplates,
  transactions,
} from "../db/schema";
import type { BankService } from "./bank-service";
import type { CatalogService } from "./catalog-service";
import type { CategoryService } from "./category-service";
import { type LedgerService, newOperationId } from "./ledger-service";
import { storedCurrency } from "./settings-service";

export type ProposalErrorCode =
  | "NOT_FOUND"
  | "IDEMPOTENCY_CONFLICT"
  | "ALREADY_DECIDED"
  | "STALE_REVISION"
  | "SUPERSEDED";

export class ProposalError extends DomainError {
  constructor(code: ProposalErrorCode, message: string, details?: unknown) {
    super(code === "NOT_FOUND" ? "NOT_FOUND" : "CONFLICT", code, message, details);
    this.name = "ProposalError";
  }
}

export interface ProposalPreview {
  proposalId: string;
  currentLedgerRevision: number;
  baseLedgerRevision: number;
  isStale: boolean;
  beforeBalances: Record<string, Cents>;
  afterBalances: Record<string, Cents>;
  deltaBalances: Record<string, Cents>;
  invalidReason?: string;
}

export interface ProposalChange {
  kind:
    | "rename"
    | "merge"
    | "assign"
    | "balance"
    | "createBank"
    | "updateBank"
    | "createAccount"
    | "updateAccount";
  subject: string;
  before: string;
  after: string;
}

export type ProposalStatus = "pending" | "approved" | "rejected" | "superseded";

function hashState(state: unknown): string {
  return crypto.createHash("sha256").update(JSON.stringify(state)).digest("hex");
}

const LEDGER_FREE_ACTIONS = new Set<ProposalPayload["action"]>([
  "update_categories",
  "update_accounts",
]);

const changedValues = (values: Array<string | number | null | undefined>) =>
  values.map((value) =>
    value === null || value === undefined || value === "" ? "—" : String(value),
  );

function shown<T>(field: string, value: T): T | string {
  return field === "accountNumber" && typeof value === "string"
    ? `•••• ${lastFourDigits(value) ?? ""}`
    : value;
}

export class ProposalService {
  constructor(
    private readonly handle: AgathaDbHandle,
    private readonly ledgerService: LedgerService,
    private readonly categoryService: CategoryService,
    private readonly catalogService: CatalogService,
    private readonly bankService: BankService,
  ) {}

  private money(amount: Cents): string {
    return formatMoney(amount, storedCurrency(this.handle));
  }

  listProposals(status?: ProposalStatus, limit?: number) {
    this.supersedeStaleProposals();
    const query = this.handle.db
      .select()
      .from(mutationProposals)
      .where(status ? eq(mutationProposals.status, status) : undefined)
      .orderBy(desc(mutationProposals.createdAt));
    const rows = limit ? query.limit(limit).all() : query.all();
    return rows.map((row) => ({
      ...row,
      payload: JSON.parse(row.payloadJson) as ProposalPayload,
      preview: row.status === "pending" ? this.computePreviewForRow(row) : null,
    }));
  }

  createCaptureProposal(input: MobileCaptureInput, today: CivilDate) {
    return this.createProposal({
      idempotencyKey: input.idempotencyKey ?? `cap-${crypto.randomUUID()}`,
      source: "mobile_capture",
      modelId: "ios-shortcut",
      summary: `${input.description} (${this.money(cents(input.amountCents))})`,
      payload: {
        action: "create_transaction",
        data: {
          accountId: input.accountId,
          type: "RealExpense",
          amountCents: input.amountCents,
          category: input.category,
          description: input.description,
          occurredOn: input.occurredOn ?? today,
          receiptId: input.receiptId,
        },
      },
    });
  }

  createProposal(input: CreateProposalInput): {
    created: boolean;
    proposal: typeof mutationProposals.$inferSelect;
    preview: ProposalPreview;
  } {
    const payloadJson = JSON.stringify(input.payload);
    const existing = this.handle.db
      .select()
      .from(mutationProposals)
      .where(eq(mutationProposals.idempotencyKey, input.idempotencyKey))
      .get();

    if (existing) {
      if (existing.payloadJson !== payloadJson) {
        throw new ProposalError(
          "IDEMPOTENCY_CONFLICT",
          `Idempotency key ${input.idempotencyKey} already used with a different payload`,
        );
      }
      return {
        created: false,
        proposal: existing,
        preview: this.computePreviewForRow(existing),
      };
    }

    this.projectLegs(input.payload, this.ledgerService.getAccountBalances());
    const baseLedgerRevision = input.baseLedgerRevision ?? this.ledgerService.getLedgerRevision();
    const baseStateHash = this.stateHashFor(input.payload);
    const row = {
      id: `prop-${crypto.randomUUID()}`,
      idempotencyKey: input.idempotencyKey,
      source: input.source,
      modelId: input.modelId ?? null,
      summary: input.summary,
      payloadJson,
      baseLedgerRevision,
      baseStateHash,
      status: "pending",
      committedTransactionId: null,
      createdAt: new Date().toISOString(),
      decidedAt: null,
    };

    this.handle.db.insert(mutationProposals).values(row).run();
    return {
      created: true,
      proposal: row,
      preview: this.computePreviewForRow(row),
    };
  }

  private projectLegs(payload: ProposalPayload, balances: Record<string, Cents>) {
    if (payload.action === "update_categories") {
      this.categoryService.assertCategoryChanges(payload.data);
      return [];
    }
    if (payload.action === "update_accounts") {
      this.assertAccountChanges(payload.data);
      return [];
    }
    if (payload.action === "create_transaction") {
      return computeTransactionLegs(payload.data);
    }
    if (payload.action === "create_transactions") {
      return payload.data.transactions.flatMap((transaction) =>
        computeTransactionLegs(transaction),
      );
    }
    if (payload.action === "pay_obligation") {
      const ob = this.handle.db
        .select()
        .from(cycleObligations)
        .where(eq(cycleObligations.id, payload.obligationId))
        .get();
      const tpl = ob
        ? this.handle.db
            .select()
            .from(recurringTemplates)
            .where(eq(recurringTemplates.id, ob.recurringTemplateId))
            .get()
        : null;
      const isTransfer = tpl?.type === "Transfer";
      return computeTransactionLegs({
        type: isTransfer ? "Transfer" : "RealExpense",
        accountId: payload.data.accountId,
        counterpartyAccountId: isTransfer
          ? (payload.data.counterpartyAccountId ?? tpl?.counterpartyAccountId)
          : null,
        amountCents: payload.data.actualCents,
      });
    }
    const { accountId, actualStatementDebtCents } = payload.data;
    const delta = computeReconciliationDelta(
      projectedCardDebtCents(balances[accountId] ?? cents(0)),
      cents(actualStatementDebtCents),
    );
    return computeTransactionLegs({
      type: "ReconciliationAdjustment",
      accountId,
      amountCents: -delta,
    });
  }

  private stateHashFor(payload: ProposalPayload): string | null {
    if (payload.action === "update_categories") {
      const { renames, assignments } = payload.data;
      const transactionIds = assignments.map((assignment) => assignment.transactionId);
      return hashState({
        categories: this.rowsTouched(
          categories,
          renames.map((rename) => rename.categoryId),
          [...renames.map((rename) => rename.name), ...assignments.map((a) => a.category)],
        ),
        assigned: transactionIds.length
          ? this.handle.db
              .select({ id: transactions.id, category: transactions.category })
              .from(transactions)
              .where(inArray(transactions.id, transactionIds))
              .orderBy(asc(transactions.id))
              .all()
          : [],
      });
    }
    if (payload.action === "update_accounts") {
      const { createBanks, bankRenames, createAccounts, accountUpdates } = payload.data;
      const bankNames = [
        ...createBanks,
        ...bankRenames.map((rename) => rename.name),
        ...[...createAccounts, ...accountUpdates].flatMap((account) => account.bank ?? []),
      ];
      return hashState({
        accounts: this.rowsTouched(
          accounts,
          accountUpdates.map((update) => update.accountId),
          [...createAccounts, ...accountUpdates].flatMap((account) => account.name ?? []),
        ),
        banks: this.rowsTouched(
          banks,
          bankRenames.map((rename) => rename.bankId),
          bankNames,
        ),
      });
    }
    return null;
  }

  private rowsTouched(
    table: typeof categories | typeof accounts | typeof banks,
    ids: string[],
    names: string[],
  ) {
    const lowerNames = [...new Set(names.map((name) => name.trim().toLowerCase()))];
    const matches = [
      ...(ids.length ? [inArray(table.id, ids)] : []),
      ...(lowerNames.length ? [inArray(sql`lower(${table.name})`, lowerNames)] : []),
    ];
    if (matches.length === 0) return [];
    return this.handle.db
      .select()
      .from(table)
      .where(or(...matches))
      .orderBy(asc(table.id))
      .all()
      .map(({ createdAt: _createdAt, ...row }) => row);
  }

  private isSuperseded(
    row: typeof mutationProposals.$inferSelect,
    payload: ProposalPayload = ProposalPayloadSchema.parse(JSON.parse(row.payloadJson)),
  ): boolean {
    return (
      row.status === "pending" &&
      row.baseStateHash !== null &&
      row.baseStateHash !== this.stateHashFor(payload)
    );
  }

  private supersedeStaleProposals() {
    const pending = this.handle.db
      .select()
      .from(mutationProposals)
      .where(eq(mutationProposals.status, "pending"))
      .all();
    const stale = pending.filter((row) => this.isSuperseded(row)).map((row) => row.id);
    if (stale.length === 0) return;
    this.handle.db
      .update(mutationProposals)
      .set({ status: "superseded", decidedAt: new Date().toISOString() })
      .where(and(eq(mutationProposals.status, "pending"), inArray(mutationProposals.id, stale)))
      .run();
  }

  private computePreviewForRow(row: typeof mutationProposals.$inferSelect): ProposalPreview {
    const currentLedgerRevision = this.ledgerService.getLedgerRevision();
    const beforeBalances = this.ledgerService.getAccountBalances();
    const afterBalances: Record<string, Cents> = { ...beforeBalances };
    const payload = ProposalPayloadSchema.parse(JSON.parse(row.payloadJson));

    let invalidReason: string | undefined;
    try {
      for (const leg of this.projectLegs(payload, beforeBalances)) {
        afterBalances[leg.accountId] = cents((afterBalances[leg.accountId] ?? 0) + leg.amountCents);
      }
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      invalidReason = err.message;
    }

    const deltaBalances: Record<string, Cents> = {};
    for (const key of new Set([...Object.keys(beforeBalances), ...Object.keys(afterBalances)])) {
      const diff = (afterBalances[key] ?? 0) - (beforeBalances[key] ?? 0);
      if (diff !== 0) {
        deltaBalances[key] = cents(diff);
      }
    }

    return {
      proposalId: row.id,
      currentLedgerRevision,
      baseLedgerRevision: row.baseLedgerRevision,
      isStale:
        !LEDGER_FREE_ACTIONS.has(payload.action) &&
        row.baseLedgerRevision !== currentLedgerRevision,
      beforeBalances,
      afterBalances,
      deltaBalances,
      ...(invalidReason ? { invalidReason } : {}),
    };
  }

  describeChanges(proposalId: string): ProposalChange[] {
    const row = this.handle.db
      .select()
      .from(mutationProposals)
      .where(eq(mutationProposals.id, proposalId))
      .get();
    if (!row) throw new ProposalError("NOT_FOUND", `Proposal not found: ${proposalId}`);
    if (row.status !== "pending") return [];
    const payload = ProposalPayloadSchema.parse(JSON.parse(row.payloadJson));
    if (payload.action === "update_categories") {
      return [
        ...payload.data.renames.map(({ categoryId, name }) => ({
          kind: this.categoryService.isMerge(categoryId, name)
            ? ("merge" as const)
            : ("rename" as const),
          subject: "",
          before: this.categoryService.list().find((c) => c.id === categoryId)?.name ?? categoryId,
          after: name,
        })),
        ...payload.data.assignments.map(({ transactionId, category }) => {
          const tx = this.handle.db
            .select()
            .from(transactions)
            .where(eq(transactions.id, transactionId))
            .get();
          return {
            kind: "assign" as const,
            subject: tx
              ? `${tx.occurredOn} · ${tx.description} (${this.money(cents(Math.abs(tx.amountCents)))})`
              : transactionId,
            before: tx?.category ?? "",
            after: category,
          };
        }),
      ];
    }
    if (payload.action === "update_accounts") return this.describeAccountChanges(payload.data);
    const preview = this.computePreviewForRow(row);
    const names = new Map(
      this.handle.db
        .select({ id: accounts.id, name: accounts.name })
        .from(accounts)
        .all()
        .map((account) => [account.id, account.name]),
    );
    return Object.keys(preview.deltaBalances).map((accountId) => ({
      kind: "balance" as const,
      subject: names.get(accountId) ?? accountId,
      before: this.money(preview.beforeBalances[accountId] ?? cents(0)),
      after: this.money(preview.afterBalances[accountId] ?? cents(0)),
    }));
  }

  private assertAccountChanges(changes: UpdateAccountsInput) {
    const banks = this.bankService.list();
    for (const { bankId, name } of changes.bankRenames) {
      this.bankService.get(bankId);
      const taken = banks.find(
        (bank) => bank.id !== bankId && bank.name.toLowerCase() === name.toLowerCase(),
      );
      if (taken) {
        throw conflict("BANK_NAME_TAKEN", `Bank ${name} already exists`, { name });
      }
    }
    for (const account of changes.createAccounts) {
      assertStorableAccountNumber(account.type, account.accountNumber);
    }
    const types = new Map(
      this.catalogService.listAccounts().map((account) => [account.id, account.type]),
    );
    for (const { accountId, accountNumber } of changes.accountUpdates) {
      const type = types.get(accountId);
      if (!type) throw notFound("NOT_FOUND", `Account ${accountId} not found`);
      assertStorableAccountNumber(type, accountNumber);
    }
  }

  private applyAccountChanges(changes: UpdateAccountsInput, actor: string) {
    for (const name of changes.createBanks) this.bankService.create(name, actor);
    for (const { bankId, name } of changes.bankRenames) {
      this.bankService.update(bankId, { name }, actor);
    }
    for (const account of changes.createAccounts) this.catalogService.createAccount(account, actor);
    for (const { accountId, ...update } of changes.accountUpdates) {
      this.catalogService.updateAccount(accountId, update, actor);
    }
  }

  private describeAccountChanges(changes: UpdateAccountsInput): ProposalChange[] {
    const banks = this.bankService.list();
    const accountsById = new Map(
      this.catalogService.listAccounts().map((account) => [account.id, account]),
    );
    return [
      ...changes.createBanks.map((name) => ({
        kind: "createBank" as const,
        subject: "",
        before: "",
        after: name,
      })),
      ...changes.bankRenames.map(({ bankId, name }) => ({
        kind: "updateBank" as const,
        subject: "",
        before: banks.find((bank) => bank.id === bankId)?.name ?? bankId,
        after: name,
      })),
      ...changes.createAccounts.map((account) => ({
        kind: "createAccount" as const,
        subject: "",
        before: "",
        after: [
          account.name,
          account.type,
          account.bank,
          account.accountNumber && `•••• ${lastFourDigits(account.accountNumber) ?? ""}`,
          this.money(cents(account.openingBalanceCents)),
        ]
          .filter(Boolean)
          .join(" · "),
      })),
      ...changes.accountUpdates.map(({ accountId, ...update }) => {
        const existing = accountsById.get(accountId);
        const fields = (Object.keys(update) as Array<keyof typeof update>).filter(
          (field) => update[field] !== undefined,
        );
        return {
          kind: "updateAccount" as const,
          subject: existing?.name ?? accountId,
          before: changedValues(fields.map((field) => shown(field, existing?.[field]))).join(" · "),
          after: changedValues(fields.map((field) => shown(field, update[field]))).join(" · "),
        };
      }),
    ];
  }

  approveProposal(
    proposalId: string,
    options?: { expectedRevision?: number },
  ): {
    proposalId: string;
    committedTransactionId: string | null;
    ledgerRevision: number;
  } {
    const tx = this.handle.sqlite.transaction(() => {
      const row = this.handle.db
        .select()
        .from(mutationProposals)
        .where(eq(mutationProposals.id, proposalId))
        .get();
      if (!row) {
        throw new ProposalError("NOT_FOUND", `Proposal not found: ${proposalId}`);
      }
      const payload = ProposalPayloadSchema.parse(JSON.parse(row.payloadJson));
      if (row.status === "superseded" || this.isSuperseded(row, payload)) {
        throw new ProposalError(
          "SUPERSEDED",
          `Proposal ${proposalId} is already superseded: what it changes was modified after it was staged`,
        );
      }
      if (row.status !== "pending") {
        throw new ProposalError(
          "ALREADY_DECIDED",
          `Proposal ${proposalId} is already ${row.status}`,
        );
      }

      const currentRevision = this.ledgerService.getLedgerRevision();
      const acceptedRevision = options?.expectedRevision ?? row.baseLedgerRevision;
      if (!LEDGER_FREE_ACTIONS.has(payload.action) && acceptedRevision !== currentRevision) {
        throw new ProposalError(
          "STALE_REVISION",
          `Ledger revision changed (${row.baseLedgerRevision} -> ${currentRevision}); refresh preview and confirm against revision ${currentRevision}`,
          this.computePreviewForRow(row),
        );
      }

      const actor = `${row.source}:${row.modelId ?? "unknown"}`;
      let committedTransactionId: string | null = null;
      let nextRevision = currentRevision;

      if (payload.action === "create_transaction") {
        const res = this.ledgerService.commitTransactionInTx(payload.data, actor);
        committedTransactionId = res.transactionId;
        nextRevision = res.ledgerRevision;
      } else if (payload.action === "create_transactions") {
        const operationId = newOperationId();
        for (const transaction of payload.data.transactions) {
          const res = this.ledgerService.commitTransactionInTx(
            transaction,
            actor,
            undefined,
            operationId,
          );
          committedTransactionId ??= res.transactionId;
          nextRevision = res.ledgerRevision;
        }
      } else if (payload.action === "pay_obligation") {
        const res = this.ledgerService.payObligationInTx(payload.obligationId, payload.data, actor);
        committedTransactionId = res.transactionId;
        nextRevision = res.ledgerRevision;
      } else if (payload.action === "reconcile_credit_card") {
        const res = this.ledgerService.reconcileCreditCardInTx(payload.data, actor);
        committedTransactionId = res.transactionId;
        nextRevision = res.ledgerRevision;
      } else if (payload.action === "update_accounts") {
        this.applyAccountChanges(payload.data, actor);
      } else {
        this.categoryService.applyCategoryChanges(payload.data, actor);
      }

      this.handle.db
        .update(mutationProposals)
        .set({
          status: "approved",
          committedTransactionId,
          decidedAt: new Date().toISOString(),
        })
        .where(eq(mutationProposals.id, proposalId))
        .run();
      this.supersedeStaleProposals();

      return {
        proposalId,
        committedTransactionId,
        ledgerRevision: nextRevision,
      };
    });

    return tx.immediate();
  }

  rejectProposal(proposalId: string): { proposalId: string; status: "rejected" } {
    const row = this.handle.db
      .select()
      .from(mutationProposals)
      .where(eq(mutationProposals.id, proposalId))
      .get();
    if (!row) {
      throw new ProposalError("NOT_FOUND", `Proposal not found: ${proposalId}`);
    }
    if (row.status !== "pending") {
      throw new ProposalError("ALREADY_DECIDED", `Proposal ${proposalId} is already ${row.status}`);
    }

    this.handle.db
      .update(mutationProposals)
      .set({ status: "rejected", decidedAt: new Date().toISOString() })
      .where(eq(mutationProposals.id, proposalId))
      .run();

    return { proposalId, status: "rejected" };
  }
}
