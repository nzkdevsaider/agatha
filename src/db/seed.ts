import fs from "node:fs";
import path from "node:path";
import { lastFourDigits } from "../core/credit-card";
import { ensureBank } from "../services/bank-service";
import { ensureCategory } from "../services/category-service";
import { type AgathaDbHandle, openAgathaDb } from "./client";
import { isEmptied, markEmptied } from "./emptied";
import {
  accounts,
  cards,
  carryoverRules,
  obligationTypes,
  recurringTemplates,
  subscriptions,
} from "./schema";

export interface SeedConfig {
  employer: string;
  expectedBiweeklyNetCents: number;
  debitFraudInsuranceCents: number;
  accounts: Array<{
    id: string;
    name: string;
    type: "Checking" | "Savings" | "CreditCard";
    openingBalanceCents: number;
    provider?: string;
    bank?: string;
    accountNumber?: string;
    dueDay?: number;
    closingDay?: number;
    monthlyInterestBps?: number;
  }>;
}

export const DEFAULT_SEED_CONFIG: SeedConfig = {
  employer: "FACTU SA",
  expectedBiweeklyNetCents: 53400,
  debitFraudInsuranceCents: 0,
  accounts: [
    {
      id: "acc-checking",
      name: "Checking / Visa Debit",
      type: "Checking",
      openingBalanceCents: 0,
      provider: "VISA",
      bank: "Panama Bank",
      accountNumber: "0000",
    },
    {
      id: "acc-savings",
      name: "Emergency Savings",
      type: "Savings",
      openingBalanceCents: 2000,
    },
    {
      id: "acc-credit",
      name: "Credit Card",
      type: "CreditCard",
      openingBalanceCents: -91232,
      provider: "VISA",
      bank: "Panama Bank",
      accountNumber: "0000",
      dueDay: 15,
      closingDay: 17,
      monthlyInterestBps: 200,
    },
  ],
};

export function loadSeedConfig(dataDir: string): SeedConfig {
  const customPath = path.join(dataDir, "seed.config.json");
  if (fs.existsSync(customPath)) {
    return JSON.parse(fs.readFileSync(customPath, "utf8")) as SeedConfig;
  }
  return DEFAULT_SEED_CONFIG;
}

function baselineTypeId(tpl: { id: string; type: string; category: string }): string {
  if (tpl.category === "Subscriptions" || tpl.id === "tpl-smartfit") return "type-subscriptions";
  if (tpl.category === "Savings" && tpl.type === "Transfer") return "type-accounts";
  if (tpl.category === "Debt" || tpl.category === "BankFees") return "type-cards";
  return "type-services";
}

export function seedAgathaDb(handle: AgathaDbHandle, config?: SeedConfig): void {
  const dataDir = process.env.AGATHA_DATA_DIR || "./data";
  const cfg = config ?? loadSeedConfig(dataDir);
  const now = new Date().toISOString();

  const systemTypes = [
    {
      id: "type-services",
      slug: "services",
      name: "Services",
      handlerKind: "standard",
      isSystem: true,
      createdAt: now,
    },
    {
      id: "type-subscriptions",
      slug: "subscriptions",
      name: "Subscriptions",
      handlerKind: "standard",
      isSystem: true,
      createdAt: now,
    },
    {
      id: "type-cards",
      slug: "cards",
      name: "Cards",
      handlerKind: "card",
      isSystem: true,
      createdAt: now,
    },
    {
      id: "type-accounts",
      slug: "accounts",
      name: "Bank accounts",
      handlerKind: "account",
      isSystem: true,
      createdAt: now,
    },
  ];

  for (const st of systemTypes) {
    handle.db.insert(obligationTypes).values(st).onConflictDoNothing().run();
  }
  const isNewInstallation =
    !config &&
    !fs.existsSync(path.join(dataDir, "seed.config.json")) &&
    !handle.db.select().from(accounts).get();
  if (isNewInstallation) markEmptied(handle);
  if (isEmptied(handle)) return;

  for (const acc of cfg.accounts) {
    const insertedAccount = handle.db
      .insert(accounts)
      .values({
        id: acc.id,
        name: acc.name,
        type: acc.type,
        openingBalanceCents: acc.openingBalanceCents,
        provider: acc.provider ?? null,
        bank: acc.bank ?? null,
        accountNumber:
          (acc.type === "CreditCard" ? lastFourDigits(acc.accountNumber) : acc.accountNumber) ??
          null,
        dueDay: acc.dueDay ?? null,
        closingDay: acc.closingDay ?? null,
        monthlyInterestBps: acc.monthlyInterestBps ?? null,
        createdAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: accounts.id })
      .all();
    if (insertedAccount.length > 0 && acc.bank?.trim()) ensureBank(handle, acc.bank);
  }

  const creditCardIdByAccount = new Map<string, string>();
  for (const acc of cfg.accounts.filter((account) => account.type === "CreditCard")) {
    const cardId = `card-${acc.id}`;
    creditCardIdByAccount.set(acc.id, cardId);
    handle.db
      .insert(cards)
      .values({
        id: cardId,
        kind: "credit",
        description: acc.name,
        bank: acc.bank ?? null,
        network: acc.provider ?? null,
        last4: lastFourDigits(acc.accountNumber),
        accountId: acc.id,
        createdAt: now,
      })
      .onConflictDoNothing()
      .run();
  }

  const baselineTemplates = [
    {
      id: "tpl-household-q15",
      name: "Household Contribution (Q15)",
      type: "RealExpense",
      category: "Household",
      expectedCents: 31000,
      assignedCycle: "Q15",
      dueDay: 15,
      cadence: "semi_monthly",
      dueMonth: null,
      accountId: "acc-checking",
      counterpartyAccountId: null,
      validFrom: "2026-01-01",
      validTo: null,
      isActive: true,
    },
    {
      id: "tpl-savings-q15",
      name: "Savings Transfer (Q15)",
      type: "Transfer",
      category: "Savings",
      expectedCents: 4000,
      assignedCycle: "Q15",
      dueDay: 15,
      cadence: "semi_monthly",
      dueMonth: null,
      accountId: "acc-checking",
      counterpartyAccountId: "acc-savings",
      validFrom: "2026-01-01",
      validTo: null,
      isActive: true,
    },
    {
      id: "tpl-cc-q15",
      name: "Credit Card Payment (Q15)",
      type: "Transfer",
      category: "Debt",
      expectedCents: 3000,
      assignedCycle: "Q15",
      dueDay: 15,
      cadence: "semi_monthly",
      dueMonth: null,
      accountId: "acc-checking",
      counterpartyAccountId: "acc-credit",
      validFrom: "2026-01-01",
      validTo: null,
      isActive: true,
    },
    {
      id: "tpl-smartfit",
      name: "Smart Fit Gym",
      type: "RealExpense",
      category: "Health",
      expectedCents: 2888,
      assignedCycle: "Q15",
      dueDay: 20,
      cadence: "monthly",
      dueMonth: null,
      accountId: "acc-checking",
      counterpartyAccountId: null,
      validFrom: "2026-01-01",
      validTo: null,
      isActive: true,
    },
    {
      id: "tpl-internet",
      name: "Internet Service",
      type: "RealExpense",
      category: "Utilities",
      expectedCents: 1396,
      assignedCycle: "Q15",
      dueDay: 18,
      cadence: "monthly",
      dueMonth: null,
      accountId: "acc-checking",
      counterpartyAccountId: null,
      validFrom: "2026-01-01",
      validTo: null,
      isActive: true,
    },
    {
      id: "tpl-electricity",
      name: "Electricity",
      type: "RealExpense",
      category: "Utilities",
      expectedCents: 750,
      assignedCycle: "Q15",
      dueDay: 18,
      cadence: "monthly",
      dueMonth: null,
      accountId: "acc-checking",
      counterpartyAccountId: null,
      validFrom: "2026-01-01",
      validTo: null,
      isActive: true,
    },
    {
      id: "tpl-household-q30",
      name: "Household Contribution (Q30)",
      type: "RealExpense",
      category: "Household",
      expectedCents: 31000,
      assignedCycle: "Q30",
      dueDay: 30,
      cadence: "semi_monthly",
      dueMonth: null,
      accountId: "acc-checking",
      counterpartyAccountId: null,
      validFrom: "2026-01-01",
      validTo: null,
      isActive: true,
    },
    {
      id: "tpl-savings-q30",
      name: "Savings Transfer (Q30)",
      type: "Transfer",
      category: "Savings",
      expectedCents: 4000,
      assignedCycle: "Q30",
      dueDay: 30,
      cadence: "semi_monthly",
      dueMonth: null,
      accountId: "acc-checking",
      counterpartyAccountId: "acc-savings",
      validFrom: "2026-01-01",
      validTo: null,
      isActive: true,
    },
    {
      id: "tpl-cc-q30",
      name: "Credit Card Payment (Q30)",
      type: "Transfer",
      category: "Debt",
      expectedCents: 3000,
      assignedCycle: "Q30",
      dueDay: 30,
      cadence: "semi_monthly",
      dueMonth: null,
      accountId: "acc-checking",
      counterpartyAccountId: "acc-credit",
      validFrom: "2026-01-01",
      validTo: null,
      isActive: true,
    },
    {
      id: "tpl-ai-subscription",
      name: "AI Tool Subscription",
      type: "RealExpense",
      category: "Subscriptions",
      expectedCents: 849,
      assignedCycle: "Q30",
      dueDay: 30,
      cadence: "monthly",
      dueMonth: null,
      accountId: "acc-checking",
      counterpartyAccountId: null,
      validFrom: "2026-01-01",
      validTo: null,
      isActive: true,
    },
    {
      id: "tpl-debit-annual",
      name: "Debit Annual Membership",
      type: "RealExpense",
      category: "BankFees",
      expectedCents: 3200,
      assignedCycle: "Q15",
      dueDay: 15,
      cadence: "annual",
      dueMonth: 10,
      accountId: "acc-checking",
      counterpartyAccountId: null,
      validFrom: "2026-01-01",
      validTo: null,
      isActive: true,
    },
    {
      id: "tpl-debit-fraud",
      name: "Debit Monthly Fraud Insurance",
      type: "RealExpense",
      category: "BankFees",
      expectedCents: cfg.debitFraudInsuranceCents,
      assignedCycle: "Q30",
      dueDay: 3,
      cadence: "monthly",
      dueMonth: null,
      accountId: "acc-checking",
      counterpartyAccountId: null,
      validFrom: "2026-01-01",
      validTo: null,
      isActive: cfg.debitFraudInsuranceCents > 0,
    },
  ];

  for (const tpl of baselineTemplates) {
    const obligationTypeId = baselineTypeId(tpl);
    const cardId =
      obligationTypeId === "type-services" || obligationTypeId === "type-accounts"
        ? null
        : (creditCardIdByAccount.get(tpl.counterpartyAccountId ?? "") ??
          creditCardIdByAccount.get(tpl.accountId) ??
          null);
    const insertedTemplate = handle.db
      .insert(recurringTemplates)
      .values({ ...tpl, obligationTypeId, cardId, maxGraceDays: 0 })
      .onConflictDoNothing()
      .returning({ id: recurringTemplates.id })
      .all();
    if (insertedTemplate.length > 0) ensureCategory(handle, tpl.category);
    if (obligationTypeId === "type-subscriptions") {
      handle.db
        .insert(subscriptions)
        .values({ id: `sub-${tpl.id}`, recurringTemplateId: tpl.id, createdAt: now })
        .onConflictDoNothing()
        .run();
    }
  }

  handle.sqlite.run(`
    UPDATE recurring_templates
    SET obligation_type_id = CASE
      WHEN LOWER(category) IN ('subscriptions', 'ai', 'streaming') THEN 'type-subscriptions'
      WHEN LOWER(category) IN ('debt', 'credit_card', 'cards', 'bankfees')
        OR counterparty_account_id IN (SELECT id FROM accounts WHERE type = 'CreditCard') THEN 'type-cards'
      ELSE 'type-services'
    END
    WHERE obligation_type_id IS NULL
  `);

  handle.db
    .insert(carryoverRules)
    .values({
      id: "rule-dec-vacation-q30",
      name: "December Vacation + Decimo Carryover Reserve",
      targetMonth: 12,
      targetHalf: "Q15",
      expectedCurrentCycleNetCents: cfg.expectedBiweeklyNetCents,
      expectedNextCycleReserveCents: cfg.expectedBiweeklyNetCents,
      releaseDay: 30,
      isActive: true,
    })
    .onConflictDoNothing()
    .run();
}

if (import.meta.main) {
  const handle = openAgathaDb();
  try {
    seedAgathaDb(handle);
    console.log("Agatha baseline seed completed.");
  } finally {
    handle.close();
  }
}
