import crypto from "node:crypto";
import { and, eq, gte, inArray, isNull } from "drizzle-orm";
import {
  type PayCycleHalf,
  type PayCycleId,
  formatCivilDate,
  getPayCycleForDate,
} from "../core/calendar";
import {
  assertStorableAccountNumber,
  cardLabel,
  isCardExpired,
  lastFourDigits,
} from "../core/credit-card";
import { allowedDueDays, isObligationPaid, resolveDueDateInCycle } from "../core/cycles";
import { DomainError, conflict, invalid, notFound } from "../core/errors";
import type {
  ChangeTemplateTypeInput,
  CreateAccountInput,
  CreateCardInput,
  CreateRuleCarryoverInput,
  CreateSubscriptionInput,
  CreateTemplateInput,
  UpdateAccountInput,
  UpdateCardInput,
  UpdateRuleCarryoverInput,
  UpdateSubscriptionInput,
  UpdateTemplateInput,
} from "../core/schemas";
import type { AgathaDbHandle } from "../db/client";
import {
  accounts,
  cards,
  carryoverRules,
  cycleObligations,
  obligationTypes,
  recurringTemplates,
  subscriptions,
  transactions,
} from "../db/schema";
import type { AuditService } from "./audit-service";
import { ensureBank, resolveBankName } from "./bank-service";
import { ensureCategory } from "./category-service";
import type { LedgerService } from "./ledger-service";

type AccountRow = typeof accounts.$inferSelect;
type CardRow = typeof cards.$inferSelect;
type TemplateRow = typeof recurringTemplates.$inferSelect;
type ObligationTypeRow = typeof obligationTypes.$inferSelect;
type CardAccountPatch = NonNullable<UpdateTemplateInput["cardAccount"]>;

const DEFAULT_OBLIGATION_TYPE_ID = "type-services";
const SUBSCRIPTION_TYPE_ID = "type-subscriptions";
const ACCOUNT_HANDLER_KIND = "account";
const BANK_ACCOUNT_TYPES = new Set(["Checking", "Savings"]);
const TRANSACTION_UPDATE_CHUNK = 500;

const pick = <T>(next: T | undefined, current: T): T => (next !== undefined ? next : current);

function assertDueDayInCycle(cycle: PayCycleHalf, dueDay: number) {
  if (!allowedDueDays(cycle).includes(dueDay)) {
    throw invalid("DUE_DAY_OUT_OF_CYCLE", `Due day ${dueDay} is outside the ${cycle} cycle`, {
      cycle,
      dueDay,
      allowed: allowedDueDays(cycle),
    });
  }
}

function chunked<T>(items: readonly T[]): T[][] {
  const groups: T[][] = [];
  for (let start = 0; start < items.length; start += TRANSACTION_UPDATE_CHUNK) {
    groups.push(items.slice(start, start + TRANSACTION_UPDATE_CHUNK));
  }
  return groups;
}

const MAIN_ACCOUNT_IDS = {
  Checking: "acc-checking",
  Savings: "acc-savings",
  CreditCard: "acc-credit",
} as const;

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
    assertStorableAccountNumber(input.type, input.accountNumber);
    const record = this.handle.sqlite.transaction(() => {
      const account = {
        id: this.findAccount(MAIN_ACCOUNT_IDS[input.type])
          ? `acc-${crypto.randomUUID().slice(0, 8)}`
          : MAIN_ACCOUNT_IDS[input.type],
        name: input.name,
        type: input.type,
        openingBalanceCents: input.openingBalanceCents,
        provider: input.provider ?? null,
        bank: resolveBankName(this.handle, input.bank) ?? null,
        accountNumber: input.accountNumber ?? null,
        dueDay: input.dueDay ?? null,
        closingDay: input.closingDay ?? null,
        monthlyInterestBps: input.monthlyInterestBps ?? null,
        createdAt: this.now().toISOString(),
      };
      this.db.insert(accounts).values(account).run();
      if (account.type === "CreditCard") this.insertCreditCardFor(account);
      return account;
    })();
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
    assertStorableAccountNumber(existing.type, input.accountNumber);
    this.handle.sqlite.transaction(() => {
      this.db
        .update(accounts)
        .set({
          name: input.name ?? existing.name,
          provider: pick(input.provider, existing.provider),
          bank: pick(resolveBankName(this.handle, input.bank), existing.bank),
          accountNumber: pick(input.accountNumber, existing.accountNumber),
          dueDay: pick(input.dueDay, existing.dueDay),
          closingDay: pick(input.closingDay, existing.closingDay),
          monthlyInterestBps: pick(input.monthlyInterestBps, existing.monthlyInterestBps),
        })
        .where(eq(accounts.id, id))
        .run();
      this.syncCreditCardFromAccount(id);
    })();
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

  private insertCreditCardFor(
    account: AccountRow,
    details: Partial<
      Pick<
        CardRow,
        "description" | "holderName" | "expiryMonth" | "expiryYear" | "creditLimitCents"
      >
    > = {},
  ) {
    const record: CardRow = {
      id: `card-${account.id}`,
      kind: "credit",
      description: details.description ?? account.name,
      bank: account.bank,
      network: account.provider,
      last4: lastFourDigits(account.accountNumber),
      holderName: details.holderName ?? null,
      expiryMonth: details.expiryMonth ?? null,
      expiryYear: details.expiryYear ?? null,
      creditLimitCents: details.creditLimitCents ?? null,
      accountId: account.id,
      isActive: true,
      createdAt: account.createdAt,
    };
    this.db.insert(cards).values(record).run();
    return record;
  }

  private requireCard(id: string) {
    const card = this.db.select().from(cards).where(eq(cards.id, id)).get();
    if (!card) throw notFound("NOT_FOUND", `Card ${id} not found`);
    return card;
  }

  private creditCardForAccount(accountId: string) {
    return this.db
      .select()
      .from(cards)
      .where(and(eq(cards.kind, "credit"), eq(cards.accountId, accountId)))
      .get();
  }

  private toCardView(card: CardRow, balances: Record<string, number>) {
    const account = this.findAccount(card.accountId);
    const balanceCents = balances[card.accountId] ?? account?.openingBalanceCents ?? 0;
    const debtCents = -balanceCents;
    return {
      ...card,
      label: cardLabel(card.bank, card.last4),
      isExpired: isCardExpired(card.expiryYear, card.expiryMonth, this.today()),
      accountName: account?.name ?? card.accountId,
      balanceCents,
      credit:
        card.kind === "credit"
          ? {
              closingDay: account?.closingDay ?? null,
              dueDay: account?.dueDay ?? null,
              monthlyInterestBps: account?.monthlyInterestBps ?? null,
              debtCents,
              limitCents: card.creditLimitCents,
              overLimit: card.creditLimitCents !== null && debtCents > card.creditLimitCents,
            }
          : null,
    };
  }

  listCards() {
    const balances = this.ledgerService.getAccountBalances();
    return this.db
      .select()
      .from(cards)
      .all()
      .map((card) => this.toCardView(card, balances));
  }

  private getCard(id: string) {
    return this.toCardView(this.requireCard(id), this.ledgerService.getAccountBalances());
  }

  createCard(input: CreateCardInput, actor = "user:ui") {
    const card = this.handle.sqlite.transaction(() => {
      const bank = ensureBank(this.handle, input.bank).name;
      if (input.kind === "credit") {
        const account: AccountRow = {
          id: `acc-${crypto.randomUUID().slice(0, 8)}`,
          name: cardLabel(bank, input.last4),
          type: "CreditCard",
          openingBalanceCents: -input.openingDebtCents,
          provider: input.network ?? null,
          bank,
          accountNumber: input.last4,
          dueDay: input.dueDay ?? null,
          closingDay: input.closingDay ?? null,
          monthlyInterestBps: input.monthlyInterestBps ?? null,
          createdAt: this.now().toISOString(),
        };
        this.db.insert(accounts).values(account).run();
        return this.insertCreditCardFor(account, input);
      }
      const account = this.findAccount(input.accountId);
      if (!account) throw notFound("NOT_FOUND", `Account ${input.accountId} not found`);
      if (!BANK_ACCOUNT_TYPES.has(account.type)) {
        throw invalid(
          "DEBIT_CARD_ACCOUNT_INVALID",
          "A debit card must draw from a checking or savings account",
        );
      }
      const record: CardRow = {
        id: `card-${crypto.randomUUID().slice(0, 8)}`,
        kind: "debit",
        description: input.description,
        bank,
        network: input.network ?? null,
        last4: input.last4,
        holderName: input.holderName ?? null,
        expiryMonth: input.expiryMonth ?? null,
        expiryYear: input.expiryYear ?? null,
        creditLimitCents: null,
        accountId: account.id,
        isActive: true,
        createdAt: this.now().toISOString(),
      };
      this.db.insert(cards).values(record).run();
      return record;
    })();
    this.audit?.record({
      actor,
      action: "card:create",
      outcome: "ok",
      entityType: "card",
      entityId: card.id,
      details: { kind: card.kind, accountId: card.accountId },
    });
    return this.getCard(card.id);
  }

  updateCard(id: string, input: UpdateCardInput, actor = "user:ui") {
    const existing = this.requireCard(id);
    this.handle.sqlite.transaction(() => {
      const bank = resolveBankName(this.handle, input.bank);
      this.db
        .update(cards)
        .set({
          description: input.description ?? existing.description,
          bank: pick(bank, existing.bank),
          network: pick(input.network, existing.network),
          last4: pick(input.last4, existing.last4),
          holderName: pick(input.holderName, existing.holderName),
          expiryMonth: pick(input.expiryMonth, existing.expiryMonth),
          expiryYear: pick(input.expiryYear, existing.expiryYear),
          creditLimitCents:
            existing.kind === "credit"
              ? pick(input.creditLimitCents, existing.creditLimitCents)
              : null,
          isActive: input.isActive ?? existing.isActive,
        })
        .where(eq(cards.id, id))
        .run();
      if (existing.kind === "credit") {
        this.patchCardAccount(existing.accountId, {
          name:
            bank !== undefined || input.last4 !== undefined
              ? cardLabel(bank ?? existing.bank, input.last4 ?? existing.last4)
              : undefined,
          provider: input.network,
          bank,
          accountNumber: input.last4,
          dueDay: input.dueDay,
          closingDay: input.closingDay,
          monthlyInterestBps: input.monthlyInterestBps,
        });
      }
    })();
    this.audit?.record({
      actor,
      action: "card:update",
      outcome: "ok",
      entityType: "card",
      entityId: id,
      details: { fields: Object.keys(input) },
    });
    return this.getCard(id);
  }

  private toSubscriptionView(subscriptionId: string, template: TemplateRow) {
    return {
      id: subscriptionId,
      templateId: template.id,
      name: template.name,
      category: template.category,
      expectedCents: template.expectedCents,
      cadence: template.cadence,
      dueMonth: template.dueMonth,
      assignedCycle: template.assignedCycle,
      dueDay: template.dueDay,
      cardId: template.cardId,
      accountId: template.accountId,
      maxGraceDays: template.maxGraceDays,
      isActive: template.isActive,
    };
  }

  listSubscriptions() {
    return this.db
      .select()
      .from(subscriptions)
      .innerJoin(recurringTemplates, eq(recurringTemplates.id, subscriptions.recurringTemplateId))
      .all()
      .map((row) => this.toSubscriptionView(row.subscriptions.id, row.recurring_templates));
  }

  private requireSubscription(id: string) {
    const row = this.db
      .select()
      .from(subscriptions)
      .innerJoin(recurringTemplates, eq(recurringTemplates.id, subscriptions.recurringTemplateId))
      .where(eq(subscriptions.id, id))
      .get();
    if (!row) throw notFound("NOT_FOUND", `Subscription ${id} not found`);
    return row;
  }

  createSubscription(input: CreateSubscriptionInput, actor = "user:ui") {
    const subscription = this.handle.sqlite.transaction(() => {
      const template = this.createTemplate(
        {
          name: input.name,
          type: "RealExpense",
          category: input.category,
          expectedCents: input.expectedCents,
          assignedCycle: input.assignedCycle,
          dueDay: input.dueDay,
          cadence: input.cadence,
          dueMonth: input.dueMonth,
          accountId: input.accountId,
          obligationTypeId: SUBSCRIPTION_TYPE_ID,
          cardId: input.cardId ?? null,
          maxGraceDays: input.maxGraceDays,
          validFrom: input.validFrom,
          isActive: true,
        },
        actor,
      );
      const record = {
        id: `sub-${crypto.randomUUID().slice(0, 8)}`,
        recurringTemplateId: template.id,
        createdAt: this.now().toISOString(),
      };
      this.db.insert(subscriptions).values(record).run();
      return record;
    })();
    return this.toSubscriptionView(
      subscription.id,
      this.requireSubscription(subscription.id).recurring_templates,
    );
  }

  updateSubscription(id: string, input: UpdateSubscriptionInput, actor = "user:ui") {
    const { recurring_templates: template } = this.requireSubscription(id);
    const { cardId, accountId, ...rest } = input;
    if (cardId === null && template.cardId !== null && !accountId) {
      throw invalid(
        "SUBSCRIPTION_ACCOUNT_REQUIRED",
        "Choose the account that pays the subscription when it leaves the card",
      );
    }
    this.updateTemplate(template.id, { ...rest, cardId, accountId }, actor);
    return this.toSubscriptionView(id, this.requireSubscription(id).recurring_templates);
  }

  listObligationTypes() {
    return this.db.select().from(obligationTypes).all();
  }

  listTemplates() {
    return this.db.select().from(recurringTemplates).all();
  }

  private requireObligationType(id: string) {
    const type = this.db.select().from(obligationTypes).where(eq(obligationTypes.id, id)).get();
    if (!type) throw notFound("NOT_FOUND", `Obligation type ${id} not found`);
    return type;
  }

  private requireTemplate(id: string) {
    const template = this.db
      .select()
      .from(recurringTemplates)
      .where(eq(recurringTemplates.id, id))
      .get();
    if (!template) throw notFound("NOT_FOUND", `Template ${id} not found`);
    return template;
  }

  private requireBankTransfer(sourceAccountId: string, destinationAccountId: string | null) {
    if (!destinationAccountId) {
      throw invalid(
        "ACCOUNT_COUNTERPARTY_REQUIRED",
        "Choose the bank account that receives this obligation's payment",
      );
    }
    const destination = this.findAccount(destinationAccountId);
    if (!destination) throw notFound("NOT_FOUND", `Account ${destinationAccountId} not found`);
    if (destination.id === sourceAccountId || !BANK_ACCOUNT_TYPES.has(destination.type)) {
      throw invalid(
        "ACCOUNT_COUNTERPARTY_INVALID",
        "The destination must be a checking or savings account different from the paying account",
      );
    }
  }

  private requireLinkedAccount(id: string) {
    const linked = this.findAccount(id);
    if (!linked) throw notFound("NOT_FOUND", `LINKED_ACCOUNT_NOT_FOUND:${id}`);
    return linked;
  }

  createTemplate(input: CreateTemplateInput, actor = "user:ui") {
    const obligationTypeId = input.obligationTypeId ?? DEFAULT_OBLIGATION_TYPE_ID;
    const obType = this.requireObligationType(obligationTypeId);
    assertDueDayInCycle(input.assignedCycle, input.dueDay);

    const tx = this.handle.sqlite.transaction(() => {
      let resolvedType = input.type;
      let resolvedAccountId = input.accountId;
      let resolvedCounterpartyId =
        input.type === "Transfer" ? (input.counterpartyAccountId ?? null) : null;
      let createdAccount: AccountRow | null = null;
      let resolvedCardId: string | null = null;

      if (input.cardId) {
        const card = this.requireCard(input.cardId);
        resolvedCardId = card.id;
        if (obType.handlerKind !== "card") {
          resolvedAccountId = card.accountId;
          resolvedCounterpartyId = resolvedType === "Transfer" ? resolvedCounterpartyId : null;
        } else if (card.kind === "credit") {
          resolvedType = "Transfer";
          resolvedAccountId = input.accountId || "acc-checking";
          resolvedCounterpartyId = card.accountId;
        } else {
          resolvedType = "RealExpense";
          resolvedAccountId = card.accountId;
          resolvedCounterpartyId = null;
        }
      } else if (obType.handlerKind === "card") {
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
            assertStorableAccountNumber("CreditCard", card.accountNumber);
            const accRecord: AccountRow = {
              id: `acc-${crypto.randomUUID().slice(0, 8)}`,
              name: card.name,
              type: "CreditCard",
              openingBalanceCents: card.openingBalanceCents,
              provider: card.provider ?? null,
              bank: resolveBankName(this.handle, card.bank) ?? null,
              accountNumber: card.accountNumber ?? null,
              dueDay: card.dueDay ?? input.dueDay,
              closingDay: card.closingDay ?? null,
              monthlyInterestBps: card.monthlyInterestBps ?? null,
              createdAt: this.now().toISOString(),
            };
            this.db.insert(accounts).values(accRecord).run();
            resolvedCardId = this.insertCreditCardFor(accRecord).id;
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

      const isBankAccountKind = obType.handlerKind === ACCOUNT_HANDLER_KIND;
      if (isBankAccountKind) {
        resolvedType = "Transfer";
        resolvedCounterpartyId = input.counterpartyAccountId ?? null;
        this.requireBankTransfer(resolvedAccountId, resolvedCounterpartyId);
      }

      if (!this.findAccount(resolvedAccountId ?? "")) {
        throw invalid("ACCOUNT_REQUIRED", "Create the account this obligation pays from first");
      }
      const record = {
        id: `tpl-${crypto.randomUUID().slice(0, 8)}`,
        name: input.name,
        type: resolvedType,
        category: ensureCategory(this.handle, input.category).name,
        expectedCents: input.expectedCents,
        assignedCycle: input.assignedCycle,
        dueDay: input.dueDay,
        cadence: input.cadence,
        dueMonth: input.cadence === "annual" ? (input.dueMonth ?? 1) : null,
        accountId: resolvedAccountId,
        counterpartyAccountId: resolvedCounterpartyId,
        obligationTypeId,
        cardId: isBankAccountKind
          ? null
          : (resolvedCardId ??
            (obligationTypeId === DEFAULT_OBLIGATION_TYPE_ID
              ? null
              : (this.creditCardForAccount(resolvedCounterpartyId ?? resolvedAccountId)?.id ??
                null))),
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
    assertStorableAccountNumber(existing.type, patch.accountNumber);
    this.db
      .update(accounts)
      .set({
        name: patch.name ?? existing.name,
        provider: pick(patch.provider, existing.provider),
        bank: pick(resolveBankName(this.handle, patch.bank), existing.bank),
        accountNumber: pick(patch.accountNumber, existing.accountNumber),
        dueDay: pick(patch.dueDay, existing.dueDay),
        closingDay: pick(patch.closingDay, existing.closingDay),
        monthlyInterestBps: pick(patch.monthlyInterestBps, existing.monthlyInterestBps),
      })
      .where(eq(accounts.id, accountId))
      .run();
    this.syncCreditCardFromAccount(accountId);
  }

  private syncCreditCardFromAccount(accountId: string) {
    const account = this.findAccount(accountId);
    if (!account) return;
    this.db
      .update(cards)
      .set({
        bank: account.bank,
        network: account.provider,
        last4: lastFourDigits(account.accountNumber),
      })
      .where(and(eq(cards.kind, "credit"), eq(cards.accountId, accountId)))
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

  private updateTemplateInTx(existing: TemplateRow, input: UpdateTemplateInput) {
    const id = existing.id;
    const nextTypeId =
      input.obligationTypeId ?? existing.obligationTypeId ?? DEFAULT_OBLIGATION_TYPE_ID;
    const obType = this.requireObligationType(nextTypeId);
    if (input.assignedCycle !== undefined || input.dueDay !== undefined) {
      assertDueDayInCycle(
        (input.assignedCycle ?? existing.assignedCycle) as PayCycleHalf,
        input.dueDay ?? existing.dueDay,
      );
    }

    if (input.accountId) this.requireLinkedAccount(input.accountId);
    let resolvedType = input.type ?? existing.type;
    let resolvedAccountId = input.accountId ?? existing.accountId;
    let resolvedCounterpartyId = pick(input.counterpartyAccountId, existing.counterpartyAccountId);

    let resolvedCardId = pick(input.cardId, existing.cardId);
    if (input.cardId) {
      const card = this.requireCard(input.cardId);
      if (obType.handlerKind !== "card") {
        resolvedAccountId = card.accountId;
      } else if (card.kind === "credit") {
        resolvedType = "Transfer";
        resolvedAccountId =
          input.accountId ?? (existing.type === "Transfer" ? existing.accountId : "acc-checking");
        resolvedCounterpartyId = card.accountId;
      } else {
        resolvedType = "RealExpense";
        resolvedAccountId = card.accountId;
        resolvedCounterpartyId = null;
      }
    } else if (obType.handlerKind === "card") {
      const targetAccId = input.linkedAccountId ?? resolvedCounterpartyId;
      if (input.linkedAccountId) {
        const linked = this.requireLinkedAccount(input.linkedAccountId);
        if (linked.type === "CreditCard") {
          resolvedType = "Transfer";
          resolvedCounterpartyId = linked.id;
          resolvedCardId = this.creditCardForAccount(linked.id)?.id ?? resolvedCardId;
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

    if (obType.handlerKind === ACCOUNT_HANDLER_KIND) {
      resolvedType = "Transfer";
      resolvedCardId = null;
      this.requireBankTransfer(resolvedAccountId, resolvedCounterpartyId);
    }

    this.db
      .update(recurringTemplates)
      .set({
        name: input.name ?? existing.name,
        type: resolvedType,
        category: input.category
          ? ensureCategory(this.handle, input.category).name
          : existing.category,
        expectedCents: input.expectedCents ?? existing.expectedCents,
        assignedCycle: input.assignedCycle ?? existing.assignedCycle,
        dueDay: input.dueDay ?? existing.dueDay,
        cadence: input.cadence ?? existing.cadence,
        dueMonth: pick(input.dueMonth, existing.dueMonth),
        accountId: resolvedAccountId,
        counterpartyAccountId: resolvedCounterpartyId,
        obligationTypeId: nextTypeId,
        cardId: resolvedCardId,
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

    return this.requireTemplate(id);
  }

  updateTemplate(id: string, input: UpdateTemplateInput, actor = "user:ui") {
    const existing = this.requireTemplate(id);
    const updated = this.handle.sqlite
      .transaction(() => this.updateTemplateInTx(existing, input))
      .immediate();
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

  private typeChangePatch(
    target: ObligationTypeRow,
    input: ChangeTemplateTypeInput,
  ): UpdateTemplateInput {
    const base = { obligationTypeId: target.id, accountId: input.accountId };
    if (target.handlerKind === "card") {
      if (!input.cardId) throw invalid("CARD_REQUIRED", "Choose the card this obligation pays");
      return { ...base, cardId: input.cardId };
    }
    if (target.handlerKind === ACCOUNT_HANDLER_KIND) {
      return {
        ...base,
        type: "Transfer",
        cardId: null,
        counterpartyAccountId: input.counterpartyAccountId ?? undefined,
      };
    }
    if (target.id === SUBSCRIPTION_TYPE_ID) {
      return {
        ...base,
        type: "RealExpense",
        counterpartyAccountId: null,
        cardId: input.cardId ?? null,
      };
    }
    return { ...base, type: "RealExpense", counterpartyAccountId: null, cardId: null };
  }

  private paidTransactionIds(templateId: string, subscriptionId: string | null) {
    const paid = this.db
      .select({ id: transactions.id, transferGroupId: transactions.transferGroupId })
      .from(cycleObligations)
      .innerJoin(transactions, eq(transactions.id, cycleObligations.transactionId))
      .where(eq(cycleObligations.recurringTemplateId, templateId))
      .all();
    const ids = new Set(paid.map((row) => row.id));
    const groups = paid.flatMap((row) => (row.transferGroupId ? [row.transferGroupId] : []));
    for (const group of chunked(groups)) {
      for (const leg of this.db
        .select({ id: transactions.id })
        .from(transactions)
        .where(inArray(transactions.transferGroupId, group))
        .all()) {
        ids.add(leg.id);
      }
    }
    if (subscriptionId) {
      for (const linked of this.db
        .select({ id: transactions.id })
        .from(transactions)
        .where(eq(transactions.subscriptionId, subscriptionId))
        .all()) {
        ids.add(linked.id);
      }
    }
    return [...ids];
  }

  changeTemplateType(id: string, input: ChangeTemplateTypeInput, actor = "user:ui") {
    const existing = this.requireTemplate(id);
    const target = this.requireObligationType(input.obligationTypeId);
    const patch = this.typeChangePatch(target, input);

    const result = this.handle.sqlite
      .transaction(() => {
        const updated = this.updateTemplateInTx(existing, patch);
        const wrapper = this.db
          .select()
          .from(subscriptions)
          .where(eq(subscriptions.recurringTemplateId, id))
          .get();
        const keepsSubscription = target.id === SUBSCRIPTION_TYPE_ID;
        const subscriptionId = keepsSubscription
          ? (wrapper?.id ?? `sub-${crypto.randomUUID().slice(0, 8)}`)
          : null;
        if (keepsSubscription && !wrapper && subscriptionId) {
          this.db
            .insert(subscriptions)
            .values({
              id: subscriptionId,
              recurringTemplateId: id,
              createdAt: this.now().toISOString(),
            })
            .run();
        }
        const relinked = this.paidTransactionIds(id, wrapper?.id ?? null);
        for (const group of chunked(relinked)) {
          this.db
            .update(transactions)
            .set({ obligationTypeId: target.id, cardId: updated.cardId, subscriptionId })
            .where(inArray(transactions.id, group))
            .run();
        }
        if (wrapper && !keepsSubscription) {
          this.db
            .update(transactions)
            .set({ subscriptionId: null })
            .where(eq(transactions.subscriptionId, wrapper.id))
            .run();
          this.db.delete(subscriptions).where(eq(subscriptions.id, wrapper.id)).run();
        }
        return { updated, relinkedTransactions: relinked.length };
      })
      .immediate();

    this.audit?.record({
      actor,
      action: "template:change_type",
      outcome: "ok",
      entityType: "template",
      entityId: id,
      details: {
        from: existing.obligationTypeId,
        to: target.id,
        cardId: result.updated.cardId,
        counterpartyAccountId: result.updated.counterpartyAccountId,
        relinkedTransactions: result.relinkedTransactions,
      },
    });
    return { ...result.updated, relinkedTransactions: result.relinkedTransactions };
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
