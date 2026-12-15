import crypto from "node:crypto";
import { and, eq, gte, isNull } from "drizzle-orm";
import { type PayCycleId, formatCivilDate, getPayCycleForDate } from "../core/calendar";
import { isObligationPaid, resolveDueDateInCycle } from "../core/cycles";
import { DomainError, conflict, invalid, notFound } from "../core/errors";
import type {
  CreateAccountInput,
  CreateObligationTypeInput,
  CreateRuleCarryoverInput,
  CreateTemplateInput,
  UpdateAccountInput,
  UpdateRuleCarryoverInput,
  UpdateTemplateInput,
} from "../core/schemas";
import type { AgathaDbHandle } from "../db/client";
import {
  accounts,
  carryoverRules,
  cycleObligations,
  obligationTypes,
  recurringTemplates,
} from "../db/schema";
import type { AuditService } from "./audit-service";
import type { LedgerService } from "./ledger-service";

type AccountRow = typeof accounts.$inferSelect;
type CardAccountPatch = NonNullable<UpdateTemplateInput["cardAccount"]>;

const DEFAULT_OBLIGATION_TYPE_ID = "type-services";

export function slugifyObligationType(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const pick = <T>(next: T | undefined, current: T): T => (next !== undefined ? next : current);

export class CatalogService {
  constructor(
    private readonly handle: AgathaDbHandle,
    private readonly ledgerService: LedgerService,
    private readonly audit?: AuditService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private get db() {
    return this.handle.db;
  }

  private today() {
    return formatCivilDate(this.now());
  }

  private findAccount(id: string) {
    return this.db.select().from(accounts).where(eq(accounts.id, id)).get();
  }

  listAccounts() {
    const balances = this.ledgerService.getAccountBalances();
    return this.db
      .select()
      .from(accounts)
      .all()
      .map((row) => ({ ...row, balanceCents: balances[row.id] ?? row.openingBalanceCents }));
  }

  createAccount(input: CreateAccountInput, actor = "user:ui") {
    const record = {
      id: `acc-${crypto.randomUUID().slice(0, 8)}`,
      name: input.name,
      type: input.type,
      openingBalanceCents: input.openingBalanceCents,
      provider: input.provider ?? null,
      bank: input.bank ?? null,
      last4: input.last4 ?? null,
      dueDay: input.dueDay ?? null,
      closingDay: input.closingDay ?? null,
      monthlyInterestBps: input.monthlyInterestBps ?? null,
      createdAt: this.now().toISOString(),
    };
    this.db.insert(accounts).values(record).run();
    this.audit?.record({
      actor,
      action: "account:create",
      outcome: "ok",
      entityType: "account",
      entityId: record.id,
      details: { name: record.name, type: record.type },
    });
    return { ...record, balanceCents: record.openingBalanceCents };
  }

  updateAccount(id: string, input: UpdateAccountInput, actor = "user:ui") {
    const existing = this.findAccount(id);
    if (!existing) throw notFound("NOT_FOUND", `Account ${id} not found`);
    this.db
      .update(accounts)
      .set({
        name: input.name ?? existing.name,
        provider: pick(input.provider, existing.provider),
        bank: pick(input.bank, existing.bank),
        last4: pick(input.last4, existing.last4),
        dueDay: pick(input.dueDay, existing.dueDay),
        closingDay: pick(input.closingDay, existing.closingDay),
        monthlyInterestBps: pick(input.monthlyInterestBps, existing.monthlyInterestBps),
      })
      .where(eq(accounts.id, id))
      .run();
    this.audit?.record({
      actor,
      action: "account:update",
      outcome: "ok",
      entityType: "account",
      entityId: id,
      details: { fields: Object.keys(input) },
    });
    return this.findAccount(id);
  }

  dismissTentative(obligationId: string, actor = "user:ui") {
    const existing = this.db
      .select()
      .from(cycleObligations)
      .where(eq(cycleObligations.id, obligationId))
      .get();
    if (!existing) throw notFound("NOT_FOUND", `Obligation ${obligationId} not found`);
    this.db
      .update(cycleObligations)
      .set({ tentativeDismissed: true })
      .where(eq(cycleObligations.id, obligationId))
      .run();
    this.audit?.record({
      actor,
      action: "obligation:dismiss_tentative",
      outcome: "ok",
      entityType: "obligation",
      entityId: obligationId,
    });
    return { id: obligationId, tentativeDismissed: true };
  }

  listObligationTypes() {
    return this.db.select().from(obligationTypes).all();
  }

  createObligationType(input: CreateObligationTypeInput, actor = "user:ui") {
    const slug = slugifyObligationType(input.slug ?? input.name);
    if (!slug) throw invalid("VALIDATION_ERROR", "Invalid obligation type slug");
    const existing = this.db
      .select()
      .from(obligationTypes)
      .where(eq(obligationTypes.slug, slug))
      .get();
    if (existing) throw conflict("DUPLICATE_SLUG", `Obligation type '${slug}' already exists`);
    const item = {
      id: `type-${crypto.randomUUID().slice(0, 8)}`,
      slug,
      name: input.name,
      handlerKind: "standard",
      isSystem: false,
      createdAt: this.now().toISOString(),
    };
    this.db.insert(obligationTypes).values(item).run();
    this.audit?.record({
      actor,
      action: "obligation_type:create",
      outcome: "ok",
      entityType: "obligation_type",
      entityId: item.id,
      details: { name: item.name, slug: item.slug },
    });
    return item;
  }

  deleteObligationType(id: string, actor = "user:ui") {
    const existing = this.db.select().from(obligationTypes).where(eq(obligationTypes.id, id)).get();
    if (!existing) throw notFound("NOT_FOUND", `Obligation type ${id} not found`);
    if (existing.isSystem) {
      throw new DomainError("FORBIDDEN", "FORBIDDEN", "System obligation types cannot be deleted");
    }
    const referencing = this.db
      .select()
      .from(recurringTemplates)
      .where(eq(recurringTemplates.obligationTypeId, id))
      .get();
    if (referencing) {
      throw conflict("CONFLICT", "Obligation type is referenced by existing obligations");
    }
    this.db.delete(obligationTypes).where(eq(obligationTypes.id, id)).run();
    this.audit?.record({
      actor,
      action: "obligation_type:delete",
      outcome: "ok",
      entityType: "obligation_type",
      entityId: id,
    });
    return { deleted: true, id };
  }

  listTemplates() {
    return this.db.select().from(recurringTemplates).all();
  }

  private requireObligationType(id: string) {
    const type = this.db.select().from(obligationTypes).where(eq(obligationTypes.id, id)).get();
    if (!type) throw notFound("NOT_FOUND", `Obligation type ${id} not found`);
    return type;
  }

  private requireLinkedAccount(id: string) {
    const linked = this.findAccount(id);
    if (!linked) throw notFound("NOT_FOUND", `LINKED_ACCOUNT_NOT_FOUND:${id}`);
    return linked;
  }

  createTemplate(input: CreateTemplateInput, actor = "user:ui") {
    const obligationTypeId = input.obligationTypeId ?? DEFAULT_OBLIGATION_TYPE_ID;
    const obType = this.requireObligationType(obligationTypeId);

    const tx = this.handle.sqlite.transaction(() => {
      let resolvedType = input.type;
      let resolvedAccountId = input.accountId;
      let resolvedCounterpartyId =
        input.type === "Transfer" ? (input.counterpartyAccountId ?? null) : null;
      let createdAccount: AccountRow | null = null;

      if (obType.handlerKind === "card") {
        if (input.linkedAccountId) {
          const linked = this.requireLinkedAccount(input.linkedAccountId);
          if (linked.type === "CreditCard") {
            resolvedType = "Transfer";
            resolvedAccountId = input.accountId || "acc-checking";
            resolvedCounterpartyId = linked.id;
          } else {
            resolvedType = "RealExpense";
            resolvedAccountId = linked.id;
            resolvedCounterpartyId = null;
          }
        } else if (input.cardAccount) {
          if (input.cardAccount.type === "CreditCard") {
            const card = input.cardAccount;
            const accRecord: AccountRow = {
              id: `acc-${crypto.randomUUID().slice(0, 8)}`,
              name: card.name,
              type: "CreditCard",
              openingBalanceCents: card.openingBalanceCents,
              provider: card.provider ?? null,
              bank: card.bank ?? null,
              last4: card.last4 ?? null,
              dueDay: card.dueDay ?? input.dueDay,
              closingDay: card.closingDay ?? null,
              monthlyInterestBps: card.monthlyInterestBps ?? null,
              createdAt: this.now().toISOString(),
            };
            this.db.insert(accounts).values(accRecord).run();
            createdAccount = accRecord;
            resolvedType = "Transfer";
            resolvedAccountId = input.accountId || "acc-checking";
            resolvedCounterpartyId = accRecord.id;
          } else {
            resolvedType = "RealExpense";
            resolvedAccountId = input.accountId || "acc-checking";
            resolvedCounterpartyId = null;
          }
        }
      }

      const record = {
        id: `tpl-${crypto.randomUUID().slice(0, 8)}`,
        name: input.name,
        type: resolvedType,
        category: input.category,
        expectedCents: input.expectedCents,
        assignedCycle: input.assignedCycle,
        dueDay: input.dueDay,
        cadence: input.cadence,
        dueMonth: input.cadence === "annual" ? (input.dueMonth ?? 1) : null,
        accountId: resolvedAccountId,
        counterpartyAccountId: resolvedCounterpartyId,
        obligationTypeId,
        maxGraceDays: input.maxGraceDays,
        validFrom: input.validFrom ?? this.today(),
        validTo: null,
        isActive: input.isActive,
      };
      this.db.insert(recurringTemplates).values(record).run();
      return { record, createdAccount };
    });

    const { record, createdAccount } = tx.immediate();
    this.audit?.record({
      actor,
      action: "template:create",
      outcome: "ok",
      entityType: "template",
      entityId: record.id,
      details: {
        name: record.name,
        expectedCents: record.expectedCents,
        obligationTypeId: record.obligationTypeId,
        createdAccountId: createdAccount?.id ?? null,
      },
    });
    return createdAccount ? { ...record, linkedAccount: createdAccount } : record;
  }

  private patchCardAccount(accountId: string, patch: CardAccountPatch) {
    const existing = this.findAccount(accountId);
    if (!existing) return;
    this.db
      .update(accounts)
      .set({
        name: patch.name ?? existing.name,
        provider: pick(patch.provider, existing.provider),
        bank: pick(patch.bank, existing.bank),
        last4: pick(patch.last4, existing.last4),
        dueDay: pick(patch.dueDay, existing.dueDay),
        closingDay: pick(patch.closingDay, existing.closingDay),
        monthlyInterestBps: pick(patch.monthlyInterestBps, existing.monthlyInterestBps),
      })
      .where(eq(accounts.id, accountId))
      .run();
  }

  private syncUnpaidObligations(templateId: string, expectedCents: number, dueDay: number) {
    const currentCycleId = getPayCycleForDate(formatCivilDate(this.now()));
    const editable = this.db
      .select()
      .from(cycleObligations)
      .where(
        and(
          eq(cycleObligations.recurringTemplateId, templateId),
          gte(cycleObligations.payCycleId, currentCycleId),
          isNull(cycleObligations.transactionId),
        ),
      )
      .all()
      .filter((row) => !isObligationPaid(row));
    for (const row of editable) {
      this.db
        .update(cycleObligations)
        .set({
          expectedCents,
          dueDate: resolveDueDateInCycle(row.payCycleId as PayCycleId, dueDay),
        })
        .where(eq(cycleObligations.id, row.id))
        .run();
    }
  }

  updateTemplate(id: string, input: UpdateTemplateInput, actor = "user:ui") {
    const existing = this.db
      .select()
      .from(recurringTemplates)
      .where(eq(recurringTemplates.id, id))
      .get();
    if (!existing) throw notFound("NOT_FOUND", `Template ${id} not found`);

    const nextTypeId =
      input.obligationTypeId ?? existing.obligationTypeId ?? DEFAULT_OBLIGATION_TYPE_ID;
    const obType = this.requireObligationType(nextTypeId);

    const tx = this.handle.sqlite.transaction(() => {
      let resolvedType = input.type ?? existing.type;
      let resolvedAccountId = input.accountId ?? existing.accountId;
      let resolvedCounterpartyId = pick(
        input.counterpartyAccountId,
        existing.counterpartyAccountId,
      );

      if (obType.handlerKind === "card") {
        const targetAccId = input.linkedAccountId ?? resolvedCounterpartyId;
        if (input.linkedAccountId) {
          const linked = this.requireLinkedAccount(input.linkedAccountId);
          if (linked.type === "CreditCard") {
            resolvedType = "Transfer";
            resolvedCounterpartyId = linked.id;
          } else {
            resolvedType = "RealExpense";
            resolvedAccountId = linked.id;
            resolvedCounterpartyId = null;
          }
        }
        if (input.cardAccount && targetAccId) {
          this.patchCardAccount(targetAccId, input.cardAccount);
        }
      }

      this.db
        .update(recurringTemplates)
        .set({
          name: input.name ?? existing.name,
          type: resolvedType,
          category: input.category ?? existing.category,
          expectedCents: input.expectedCents ?? existing.expectedCents,
          assignedCycle: input.assignedCycle ?? existing.assignedCycle,
          dueDay: input.dueDay ?? existing.dueDay,
          cadence: input.cadence ?? existing.cadence,
          dueMonth: pick(input.dueMonth, existing.dueMonth),
          accountId: resolvedAccountId,
          counterpartyAccountId: resolvedCounterpartyId,
          obligationTypeId: nextTypeId,
          maxGraceDays: input.maxGraceDays ?? existing.maxGraceDays,
          isActive: input.isActive ?? existing.isActive,
        })
        .where(eq(recurringTemplates.id, id))
        .run();

      this.syncUnpaidObligations(
        id,
        input.expectedCents ?? existing.expectedCents,
        input.dueDay ?? existing.dueDay,
      );

      return this.db.select().from(recurringTemplates).where(eq(recurringTemplates.id, id)).get();
    });

    const updated = tx.immediate();
    this.audit?.record({
      actor,
      action: "template:update",
      outcome: "ok",
      entityType: "template",
      entityId: id,
      details: input,
    });
    return updated;
  }

  deactivateTemplate(id: string, actor = "user:ui") {
    const existing = this.db
      .select()
      .from(recurringTemplates)
      .where(eq(recurringTemplates.id, id))
      .get();
    if (!existing) throw notFound("NOT_FOUND", `Template ${id} not found`);
    this.db
      .update(recurringTemplates)
      .set({ isActive: false, validTo: this.today() })
      .where(eq(recurringTemplates.id, id))
      .run();
    this.audit?.record({
      actor,
      action: "template:deactivate",
      outcome: "ok",
      entityType: "template",
      entityId: id,
    });
    return { id, isActive: false };
  }

  listCarryoverRules() {
    return this.db.select().from(carryoverRules).all();
  }

  createCarryoverRule(input: CreateRuleCarryoverInput, actor = "user:ui") {
    const item = { id: `rule-${crypto.randomUUID().slice(0, 8)}`, ...input };
    this.db.insert(carryoverRules).values(item).run();
    this.audit?.record({
      actor,
      action: "rule:create",
      outcome: "ok",
      entityType: "rule",
      entityId: item.id,
      details: item,
    });
    return item;
  }

  private requireCarryoverRule(id: string) {
    const rule = this.db.select().from(carryoverRules).where(eq(carryoverRules.id, id)).get();
    if (!rule) throw notFound("NOT_FOUND", `Carryover rule ${id} not found`);
    return rule;
  }

  updateCarryoverRule(id: string, input: UpdateRuleCarryoverInput, actor = "user:ui") {
    const existing = this.requireCarryoverRule(id);
    this.db
      .update(carryoverRules)
      .set({
        name: input.name ?? existing.name,
        targetMonth: input.targetMonth ?? existing.targetMonth,
        targetHalf: input.targetHalf ?? existing.targetHalf,
        expectedCurrentCycleNetCents:
          input.expectedCurrentCycleNetCents ?? existing.expectedCurrentCycleNetCents,
        expectedNextCycleReserveCents:
          input.expectedNextCycleReserveCents ?? existing.expectedNextCycleReserveCents,
        releaseDay: input.releaseDay ?? existing.releaseDay,
        isActive: input.isActive ?? existing.isActive,
      })
      .where(eq(carryoverRules.id, id))
      .run();
    this.audit?.record({
      actor,
      action: "rule:update",
      outcome: "ok",
      entityType: "rule",
      entityId: id,
      details: input,
    });
    return this.requireCarryoverRule(id);
  }

  deleteCarryoverRule(id: string, actor = "user:ui") {
    this.requireCarryoverRule(id);
    this.db.delete(carryoverRules).where(eq(carryoverRules.id, id)).run();
    this.audit?.record({
      actor,
      action: "rule:delete",
      outcome: "ok",
      entityType: "rule",
      entityId: id,
    });
    return { deleted: true, id };
  }
}
