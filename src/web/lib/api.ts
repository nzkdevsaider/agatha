import type { DashboardLayout, MetricEvaluation, MetricId } from "../../core/dashboard";
import type { Locale } from "../../core/locales";
export interface AccountView {
  id: string;
  name: string;
  type: "Checking" | "Savings" | "CreditCard";
  balanceCents: number;
  openingBalanceCents?: number;
  provider: string | null;
  bank: string | null;
  accountNumber: string | null;
  dueDay: number | null;
  closingDay: number | null;
  monthlyInterestBps: number | null;
}

export interface ObligationTypeView {
  id: string;
  slug: string;
  name: string;
  handlerKind: "standard" | "card" | "account";
  isSystem: boolean;
  createdAt: string;
}

export interface CardView {
  id: string;
  kind: "credit" | "debit";
  label: string;
  description: string;
  bank: string | null;
  network: string | null;
  last4: string | null;
  holderName: string | null;
  expiryMonth: number | null;
  expiryYear: number | null;
  isExpired: boolean;
  accountId: string;
  accountName: string;
  balanceCents: number;
  isActive: boolean;
  createdAt: string;
  credit: {
    closingDay: number | null;
    dueDay: number | null;
    monthlyInterestBps: number | null;
    debtCents: number;
    limitCents: number | null;
    overLimit: boolean;
  } | null;
}

export interface CardDetailsInput {
  description?: string;
  bank: string;
  network?: string | null;
  last4: string;
  holderName?: string | null;
  expiryMonth?: number | null;
  expiryYear?: number | null;
}

export type CreateCardInput =
  | (CardDetailsInput & {
      kind: "credit";
      closingDay?: number | null;
      dueDay?: number | null;
      monthlyInterestBps?: number | null;
      openingDebtCents?: number;
      creditLimitCents?: number | null;
    })
  | (CardDetailsInput & { kind: "debit"; accountId: string });

export type UpdateCardInput = Partial<CardDetailsInput> & {
  creditLimitCents?: number | null;
  closingDay?: number | null;
  dueDay?: number | null;
  monthlyInterestBps?: number | null;
  isActive?: boolean;
};

export interface SubscriptionView {
  id: string;
  templateId: string;
  name: string;
  category: string;
  expectedCents: number;
  cadence: "semi_monthly" | "monthly" | "annual";
  dueMonth: number | null;
  assignedCycle: "Q15" | "Q30";
  dueDay: number;
  cardId: string | null;
  accountId: string;
  maxGraceDays: number;
  isActive: boolean;
}

export interface SubscriptionInput {
  name: string;
  category?: string;
  expectedCents: number;
  cadence: "semi_monthly" | "monthly" | "annual";
  dueMonth?: number | null;
  assignedCycle: "Q15" | "Q30";
  dueDay: number;
  cardId?: string | null;
  accountId?: string;
  maxGraceDays?: number;
}

export interface CarryoverRuleView {
  id: string;
  name: string;
  targetMonth: number;
  targetHalf: "Q15" | "Q30";
  expectedCurrentCycleNetCents: number;
  expectedNextCycleReserveCents: number;
  releaseDay: number;
  isActive: boolean;
}

export interface TemplateView {
  id: string;
  name: string;
  type: "RealExpense" | "Transfer";
  category: string;
  expectedCents: number;
  assignedCycle: "Q15" | "Q30";
  dueDay: number;
  cadence: "semi_monthly" | "monthly" | "annual";
  dueMonth: number | null;
  accountId: string;
  counterpartyAccountId: string | null;
  obligationTypeId: string | null;
  cardId: string | null;
  maxGraceDays: number;
  validFrom: string;
  validTo: string | null;
  isActive: boolean;
}

export interface ChangeTemplateTypeInput {
  obligationTypeId: string;
  cardId?: string | null;
  counterpartyAccountId?: string | null;
  accountId?: string;
}

export interface AutoBackupStatusView {
  enabled: boolean;
  intervalMs: number;
  lastBackupAt: string | null;
  lastBackedUpRevision: number | null;
  lastBackedUpReceiptCount: number | null;
  lastSnapshotDir: string | null;
  dirty: boolean;
  lastError: string | null;
}

export interface ObligationView {
  id: string;
  templateId: string;
  payCycleId: string;
  name: string;
  type: "RealExpense" | "Transfer";
  category: string;
  expectedCents: number;
  actualCents: number | null;
  dueDate: string;
  maxGraceDays: number;
  graceDaysRemaining: number | null;
  status:
    | "Upcoming"
    | "Due"
    | "GracePeriod"
    | "Overdue"
    | "PaidUnverified"
    | "PaidWithProof"
    | "Reconciled";
  hasReceipt: boolean;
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

export interface ObligationHistoryView {
  today: string;
  totalCount: number;
  limit: number;
  offset: number;
  items: ObligationView[];
}

export interface ObligationHistoryParams {
  payCycleId?: string;
  beforePayCycleId?: string;
  status?: ObligationView["status"];
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export interface UnpayObligationResult {
  reversedTransactionId: string | null;
  ledgerRevision: number;
}

export interface VirtualTentativeMovementView {
  kind: "virtual_obligation";
  id: string;
  obligationId: string;
  payCycleId: string;
  source: "system_obligation";
  name: string;
  summary: string;
  type: "RealExpense" | "Transfer";
  category: string;
  expectedCents: number;
  dueDate: string;
  status: ObligationView["status"];
  graceDaysRemaining: number | null;
  accountId: string;
  counterpartyAccountId: string | null;
  preview: {
    accountId: string;
    beforeBalanceCents: number;
    afterBalanceCents: number;
  };
}

export interface LeakView {
  code: string;
  severity: "warning" | "critical";
  amountCents: number;
  message: string;
  entityId?: string;
}

export interface ForecastRowView {
  payCycleId: string;
  expectedIncomeCents: number;
  expectedCommittedCents: number;
  projectedFreeCashCents: number;
  obligationCount: number;
}

export interface CreditCardStatusView {
  accountId: string;
  name: string;
  debtCents: number;
  estimatedMonthlyInterestCents: number;
  cycle: {
    currentStatementStart: string;
    currentStatementClose: string;
    nextPaymentDueDate: string;
    sameDayPaydayCollision: boolean;
    settlementWarningActive: boolean;
    daysUntilDue: number;
  };
}

export type NotificationSeverity = "info" | "warning" | "critical";

export interface AppNotificationView {
  id: string;
  module: string;
  kind: string;
  severity: NotificationSeverity;
  on: string;
  entityType: string;
  entityId: string;
  params: Record<string, string | number>;
  action?:
    | { type: "pay_obligation"; obligationId: string }
    | { type: "review_proposal"; proposalId: string }
    | { type: "open_card"; cardId: string };
}

export interface LayoutVersionView {
  layout: DashboardLayout;
  savedAt: string | null;
  source: "user" | "ai" | "default";
}

export interface LayoutHistoryView {
  current: LayoutVersionView;
  items: LayoutVersionView[];
}

export interface DashboardView {
  today: string;
  layout: DashboardLayout;
  metrics: Record<MetricId, MetricEvaluation>;
  payCycleId: string;
  window: {
    payCycleId: string;
    payDay: string;
    startDate: string;
    endDate: string;
    totalDays: number;
  };
  ledgerRevision: number;
  summary: {
    payCycleId: string;
    totalCommittedCents: number;
    unpaidCommittedCents: number;
    priorCycleUnpaidCents: number;
    quarantinedCents: number;
    availableCheckingCents: number;
    freeCashCents: number;
    remainingDays: number;
    dailyAllowanceCents: number;
  };
  carryover: {
    payCycleId: string;
    currentCycleFundingCents: number;
    quarantinedReserveCents: number;
    surplusCents: number;
    shortfallCents: number;
    isLocked: boolean;
    releaseDate: string;
  } | null;
  accounts: AccountView[];
  obligations: ObligationView[];
  pendingPreviousObligations: ObligationView[];
  priorCycleUnpaidCount: number;
  creditCard: CreditCardStatusView | null;
  creditCards: CreditCardStatusView[];
  leaks: LeakView[];
  pendingProposals: number;
  pendingTentativeCount: number;
  notificationCount: number;
  forecast: ForecastRowView[];
  netWorthHistory: Array<{ payCycleId: string; netWorthCents: number }>;
  spendingByCategory: Array<{ category: string; amountCents: number }>;
  autoBackup: AutoBackupStatusView | null;
}

export interface CategoryView {
  id: string;
  name: string;
  isActive: boolean;
  usageCount: number;
  createdAt: string;
}

export interface DeletedBankView {
  id: string;
  name: string;
  migratedTo: string | null;
  accounts: number;
  cards: number;
}

export interface BankView {
  id: string;
  name: string;
  isActive: boolean;
  usageCount: number;
  accountCount: number;
  cardCount: number;
  createdAt: string;
}

export interface TransactionRowView {
  id: string;
  accountId: string;
  type: "Income" | "RealExpense" | "Transfer" | "ReconciliationAdjustment";
  amountCents: number;
  category: string;
  description: string;
  occurredOn: string;
  postedOn: string;
  payCycleId: string;
  transferGroupId: string | null;
  receiptId: string | null;
  obligationTypeId: string | null;
  cardId: string | null;
  subscriptionId: string | null;
  createdAt: string;
}

export interface TransactionDetailView {
  transaction: TransactionRowView;
  legs: TransactionRowView[];
  origin: {
    actor: string | null;
    proposal: { id: string; source: string; modelId: string | null; summary: string } | null;
  };
}

export type ProposalPayload =
  | {
      action: "create_transaction";
      data: {
        accountId: string;
        counterpartyAccountId?: string;
        amountCents: number;
        category: string;
        description: string;
        occurredOn: string;
      };
    }
  | {
      action: "create_transactions";
      data: {
        transactions: Array<{
          accountId: string;
          counterpartyAccountId?: string;
          amountCents: number;
          category: string;
          description: string;
          occurredOn: string;
        }>;
      };
    }
  | {
      action: "pay_obligation";
      obligationId: string;
      data: {
        actualCents: number;
        paidOn: string;
        accountId: string;
        counterpartyAccountId?: string;
        notes?: string;
      };
    }
  | {
      action: "reconcile_credit_card";
      data: {
        accountId: string;
        statementClosingDate: string;
        actualStatementDebtCents: number;
        notes?: string;
      };
    }
  | {
      action: "update_categories";
      data: {
        renames: Array<{ categoryId: string; name: string }>;
        assignments: Array<{ transactionId: string; category: string }>;
      };
    }
  | {
      action: "update_accounts";
      data: {
        createBanks: string[];
        bankRenames: Array<{ bankId: string; name: string }>;
        createAccounts: Array<{ name: string; type: string }>;
        accountUpdates: Array<{ accountId: string; name?: string }>;
      };
    };

export interface ProposalChangeView {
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

export interface StagedProposalView {
  id: string;
  summary: string;
}

export interface ProposalView {
  payload?: ProposalPayload;
  id: string;
  idempotencyKey: string;
  source: "ai" | "mobile_capture";
  modelId: string | null;
  summary: string;
  baseLedgerRevision: number;
  status: "pending" | "approved" | "rejected" | "superseded";
  createdAt: string;
  preview: {
    currentLedgerRevision: number;
    baseLedgerRevision: number;
    isStale: boolean;
    beforeBalances: Record<string, number>;
    afterBalances: Record<string, number>;
    deltaBalances: Record<string, number>;
  } | null;
}

export interface OfxPreviewItemView {
  fitId: string;
  refNum: string | null;
  postedOn: string;
  amountCents: number;
  memo: string;
  suggestedType: "Income" | "RealExpense" | "Transfer";
  suggestedCategory: string;
  suggestedCounterpartyType: "CreditCard" | "Savings" | null;
  suggestedCounterpartyAccountId: string | null;
  duplicateStatus: "new" | "exact_fitid" | "potential_duplicate";
  defaultDecision: "import" | "skip";
  matchedExisting: {
    id: string;
    occurredOn: string;
    amountCents: number;
    description: string;
    type: string;
    externalFitId: string | null;
  } | null;
}

export interface OfxPreviewResponseView {
  accountId: string;
  bankId: string | null;
  bankAccountId: string | null;
  currency: string;
  ledgerBalanceCents: number | null;
  items: OfxPreviewItemView[];
}

export interface AuditEventView {
  id: number;
  traceId: string;
  actor: string;
  action: string;
  outcome: "ok" | "error";
  entityType: string | null;
  entityId: string | null;
  detailsJson: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  ledgerRevision: number;
  invariantCheckPassed: boolean;
  createdAt: string;
}

export type SettingValue = string | number | boolean;

interface SettingItemBase {
  key: string;
  module: string;
  value: SettingValue;
}

export type SettingItemView =
  | (SettingItemBase & { type: "switch"; default: boolean })
  | (SettingItemBase & { type: "text"; default: string; maxLength?: number })
  | (SettingItemBase & { type: "number"; default: number; min: number; max: number })
  | (SettingItemBase & { type: "select"; default: string; options: string[] });

export type AiProvider = "ollama" | "gemini" | "custom";

export interface AiProfileView {
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
}

export interface AiPublicConfigView {
  provider: AiProvider;
  profiles: Partial<Record<AiProvider, AiProfileView>>;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  redactPii: boolean;
}

export interface AiModelView {
  id: string;
  vision: boolean | null;
  tools: boolean | null;
}

export interface AiCapabilitiesView {
  provider: AiProvider;
  vision: boolean | null;
}

export interface SkippedDuplicateView {
  accountId: string;
  amountCents: number;
  occurredOn: string;
  description: string;
  match: { description: string; occurredOn: string; pending: boolean };
}

export interface LedgerCommitsView {
  head: string | null;
  verification: { ok: boolean; brokenOperationId: string | null; orphans: number };
  commits: Array<{
    operationId: string;
    hash: string;
    createdAt: string;
    movements: Array<{
      id: string;
      accountId: string;
      amountCents: number;
      description: string;
      occurredOn: string;
      transferGroupId: string | null;
    }>;
  }>;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | undefined,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
    throw new ApiError(
      errBody.message ?? errBody.error ?? `Request failed (${res.status})`,
      res.status,
      errBody.error,
    );
  }
  return (await res.json()) as T;
}

export const api = {
  saveDashboardLayout: (layout: DashboardLayout) =>
    requestJson<{ layout: DashboardLayout; canUndo: boolean }>("/api/dashboard/layout", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(layout),
    }),
  getDashboardLayoutHistory: () => requestJson<LayoutHistoryView>("/api/dashboard/layout/history"),
  restoreDashboardLayout: (index: number) =>
    requestJson<{ layout: DashboardLayout; canUndo: boolean }>("/api/dashboard/layout/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ index }),
    }),
  resetDashboardLayout: () =>
    requestJson<{ layout: DashboardLayout; canUndo: boolean }>("/api/dashboard/layout/reset", {
      method: "POST",
    }),
  getDashboard: (params?: { payCycleId?: string; today?: string }) => {
    const qs = new URLSearchParams();
    if (params?.payCycleId) qs.set("payCycleId", params.payCycleId);
    if (params?.today) qs.set("today", params.today);
    const query = qs.toString();
    return requestJson<DashboardView>(`/api/dashboard${query ? `?${query}` : ""}`);
  },
  getLedgerCommits: () => requestJson<LedgerCommitsView>("/api/ledger/commits"),
  deleteLedgerCommits: (
    mode: "drop" | "reset",
    body: { operationId: string; expectedHead: string },
  ) =>
    requestJson<{ removed: number; head: string | null }>(`/api/ledger/commits/${mode}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getAccounts: () => requestJson<{ items: AccountView[] }>("/api/accounts"),
  createAccount: (body: {
    name: string;
    type: "Checking" | "Savings" | "CreditCard";
    openingBalanceCents: number;
    provider?: string | null;
    bank?: string | null;
    accountNumber?: string | null;
    dueDay?: number | null;
    closingDay?: number | null;
    monthlyInterestBps?: number | null;
  }) =>
    requestJson<AccountView>("/api/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  updateAccount: (
    id: string,
    body: {
      name?: string;
      provider?: string | null;
      bank?: string | null;
      accountNumber?: string | null;
      dueDay?: number | null;
      closingDay?: number | null;
      monthlyInterestBps?: number | null;
    },
  ) =>
    requestJson<AccountView>(`/api/accounts/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getBanks: () => requestJson<{ items: BankView[] }>("/api/banks"),
  createBank: (name: string) =>
    requestJson<BankView>("/api/banks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }),
  updateBank: (id: string, body: { name?: string; isActive?: boolean }) =>
    requestJson<BankView>(`/api/banks/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  deleteBank: (id: string, migrateToBankId?: string) =>
    requestJson<DeletedBankView>(`/api/banks/${id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(migrateToBankId ? { migrateToBankId } : {}),
    }),
  getCategories: () => requestJson<{ items: CategoryView[] }>("/api/categories"),
  createCategory: (name: string) =>
    requestJson<CategoryView>("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }),
  updateCategory: (id: string, body: { name?: string; isActive?: boolean }) =>
    requestJson<CategoryView>(`/api/categories/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  setTransactionCategory: (transactionId: string, category: string) =>
    requestJson<{ transactionId: string; category: string }>(
      `/api/transactions/${transactionId}/category`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category }),
      },
    ),
  getCards: () => requestJson<{ items: CardView[] }>("/api/cards"),
  createCard: (body: CreateCardInput) =>
    requestJson<{ item: CardView }>("/api/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  updateCard: (id: string, body: UpdateCardInput) =>
    requestJson<{ item: CardView }>(`/api/cards/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getSubscriptions: () => requestJson<{ items: SubscriptionView[] }>("/api/subscriptions"),
  createSubscription: (body: SubscriptionInput) =>
    requestJson<{ item: SubscriptionView }>("/api/subscriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  updateSubscription: (id: string, body: Partial<SubscriptionInput> & { isActive?: boolean }) =>
    requestJson<{ item: SubscriptionView }>(`/api/subscriptions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getObligationTypes: () => requestJson<{ items: ObligationTypeView[] }>("/api/obligation-types"),
  getTemplates: () => requestJson<{ items: TemplateView[] }>("/api/templates"),
  createTemplate: (body: {
    name: string;
    type: "RealExpense" | "Transfer";
    category: string;
    expectedCents: number;
    assignedCycle: "Q15" | "Q30";
    dueDay: number;
    cadence: "semi_monthly" | "monthly" | "annual";
    dueMonth?: number | null;
    accountId?: string;
    counterpartyAccountId?: string | null;
    obligationTypeId?: string;
    maxGraceDays?: number;
    cardId?: string | null;
  }) =>
    requestJson<TemplateView>("/api/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  updateTemplate: (
    id: string,
    body: {
      name?: string;
      type?: "RealExpense" | "Transfer";
      category?: string;
      expectedCents?: number;
      assignedCycle?: "Q15" | "Q30";
      dueDay?: number;
      cadence?: "semi_monthly" | "monthly" | "annual";
      dueMonth?: number | null;
      obligationTypeId?: string;
      maxGraceDays?: number;
      linkedAccountId?: string | null;
      cardAccount?: {
        name?: string;
        type?: "CreditCard" | "Checking";
        provider?: string | null;
        bank?: string | null;
        accountNumber?: string | null;
        dueDay?: number | null;
        closingDay?: number | null;
        monthlyInterestBps?: number | null;
      };
      isActive?: boolean;
    },
  ) =>
    requestJson<TemplateView>(`/api/templates/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  changeTemplateType: (id: string, body: ChangeTemplateTypeInput) =>
    requestJson<TemplateView & { relinkedTransactions: number }>(`/api/templates/${id}/type`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  deleteTemplate: (id: string) =>
    requestJson<{ id: string; isActive: boolean }>(`/api/templates/${id}`, { method: "DELETE" }),
  dismissTentativeObligation: (obligationId: string) =>
    requestJson<{ id: string; tentativeDismissed: boolean }>(
      `/api/obligations/${obligationId}/dismiss-tentative`,
      { method: "POST" },
    ),
  getNotifications: (today?: string) =>
    requestJson<{ today: string; items: AppNotificationView[] }>(
      `/api/notifications${today ? `?today=${encodeURIComponent(today)}` : ""}`,
    ),
  dismissNotification: (id: string) =>
    requestJson<{ id: string }>(`/api/notifications/${encodeURIComponent(id)}/dismiss`, {
      method: "POST",
    }),
  getTentativeMovements: (today?: string) =>
    requestJson<{
      today: string;
      virtualObligations: VirtualTentativeMovementView[];
      proposals: ProposalView[];
      totalCount: number;
    }>(`/api/tentative-movements${today ? `?today=${encodeURIComponent(today)}` : ""}`),
  getRules: () => requestJson<{ carryoverRules: CarryoverRuleView[] }>("/api/rules"),
  createCarryoverRule: (body: {
    name: string;
    targetMonth: number;
    targetHalf: "Q15" | "Q30";
    expectedCurrentCycleNetCents: number;
    expectedNextCycleReserveCents: number;
    releaseDay: number;
    isActive?: boolean;
  }) =>
    requestJson<{ item: CarryoverRuleView }>("/api/rules/carryover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  updateCarryoverRule: (
    id: string,
    body: Partial<{
      name: string;
      targetMonth: number;
      targetHalf: "Q15" | "Q30";
      expectedCurrentCycleNetCents: number;
      expectedNextCycleReserveCents: number;
      releaseDay: number;
      isActive: boolean;
    }>,
  ) =>
    requestJson<{ item: CarryoverRuleView }>(`/api/rules/carryover/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  deleteCarryoverRule: (id: string) =>
    requestJson<{ deleted: boolean; id: string }>(`/api/rules/carryover/${id}`, {
      method: "DELETE",
    }),
  getTransactions: (params?: {
    payCycleId?: string;
    type?: string;
    accountId?: string;
    category?: string;
    bank?: string;
    from?: string;
    to?: string;
    q?: string;
    obligationTypeId?: string;
    cardId?: string;
    subscriptionId?: string;
    sort?: "occurred" | "recorded";
    offset?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams({ limit: "50" });
    for (const [key, value] of Object.entries(params ?? {})) {
      if (value !== undefined && value !== "") qs.set(key, String(value));
    }
    return requestJson<{ total: number; items: TransactionRowView[] }>(
      `/api/transactions?${qs.toString()}`,
    );
  },
  getTransaction: (id: string) =>
    requestJson<TransactionDetailView>(`/api/transactions/${encodeURIComponent(id)}`),
  createTransaction: (body: {
    accountId: string;
    counterpartyAccountId?: string;
    type: "Income" | "RealExpense" | "Transfer" | "ReconciliationAdjustment";
    amountCents: number;
    category: string;
    description: string;
    occurredOn: string;
    receiptId?: string;
  }) =>
    requestJson("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  uploadReceipt: async (file: File): Promise<{ id: string; originalName: string }> => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/receipts", { method: "POST", body: form });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(err.message ?? `Upload failed (${res.status})`);
    }
    return (await res.json()) as { id: string; originalName: string };
  },
  payObligation: (
    obligationId: string,
    body: {
      actualCents: number;
      paidOn: string;
      accountId: string;
      counterpartyAccountId?: string;
      receiptId?: string;
      notes?: string;
    },
  ) =>
    requestJson(`/api/obligations/${obligationId}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  unpayObligation: (obligationId: string) =>
    requestJson<UnpayObligationResult>(`/api/obligations/${obligationId}/unpay`, {
      method: "POST",
    }),
  attachObligationReceipt: (obligationId: string, receiptId: string) =>
    requestJson<{ id: string; receiptId: string }>(`/api/obligations/${obligationId}/receipt`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ receiptId }),
    }),
  getObligationHistory: (params: ObligationHistoryParams = {}) => {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") qs.set(key, String(value));
    }
    const query = qs.toString();
    return requestJson<ObligationHistoryView>(
      `/api/obligations/history${query ? `?${query}` : ""}`,
    );
  },
  reconcileCreditCard: (body: {
    accountId: string;
    statementClosingDate: string;
    actualStatementDebtCents: number;
    notes?: string;
  }) =>
    requestJson("/api/reconcile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getProposals: (params?: { status?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.limit) qs.set("limit", String(params.limit));
    const query = qs.toString();
    return requestJson<{ items: ProposalView[] }>(`/api/proposals${query ? `?${query}` : ""}`);
  },
  approveProposal: (proposalId: string, expectedRevision?: number) =>
    requestJson(`/api/proposals/${proposalId}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(expectedRevision !== undefined ? { expectedRevision } : {}),
    }),
  getProposalChanges: (proposalId: string) =>
    requestJson<{ items: ProposalChangeView[] }>(`/api/proposals/${proposalId}/changes`),
  rejectProposal: (proposalId: string) =>
    requestJson(`/api/proposals/${proposalId}/reject`, { method: "POST" }),
  previewOfxImport: async (file: File, accountId: string): Promise<OfxPreviewResponseView> => {
    const form = new FormData();
    form.append("file", file);
    form.append("accountId", accountId);
    const res = await fetch("/api/import/ofx/preview", { method: "POST", body: form });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(err.message ?? `OFX preview failed (${res.status})`);
    }
    return (await res.json()) as OfxPreviewResponseView;
  },
  commitOfxImport: (body: {
    accountId: string;
    items: Array<{
      fitId: string;
      postedOn: string;
      amountCents: number;
      type: "Income" | "RealExpense" | "Transfer";
      category: string;
      description: string;
      counterpartyAccountId?: string | null;
      decision: "import" | "skip" | "replace" | "keep_distinct";
      replaceTransactionId?: string | null;
    }>;
  }) =>
    requestJson<{
      importedCount: number;
      replacedCount: number;
      skippedCount: number;
      createdTransactionIds: string[];
    }>("/api/import/ofx/commit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getAuditEvents: (params?: { actor?: string; outcome?: "ok" | "error"; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.actor) qs.set("actor", params.actor);
    if (params?.outcome) qs.set("outcome", params.outcome);
    qs.set("limit", String(params?.limit ?? 30));
    return requestJson<{ total: number; items: AuditEventView[] }>(`/api/audit?${qs.toString()}`);
  },
  getSettings: () => requestJson<{ items: SettingItemView[] }>("/api/settings"),
  wipeDatabase: () =>
    requestJson<{ wiped: true }>("/api/database/wipe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: "DELETE" }),
    }),
  updateSetting: (key: string, value: SettingValue) =>
    requestJson<{ item: SettingItemView }>("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, value }),
    }),
  getAiConfig: () => requestJson<AiPublicConfigView>("/api/ai/config"),
  updateAiConfig: (body: {
    provider?: AiProvider;
    baseUrl?: string;
    model?: string;
    apiKey?: string;
    redactPii?: boolean;
  }) =>
    requestJson<AiPublicConfigView>("/api/ai/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  testAiConnection: (draft: {
    provider: AiProvider;
    baseUrl: string;
    model: string;
    apiKey?: string;
  }) =>
    requestJson<{
      ok: boolean;
      baseUrl: string;
      model: string;
      availableModels: string[];
      error?: string;
    }>("/api/ai/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    }),
  listAiModels: (draft: { provider: AiProvider; baseUrl: string; apiKey?: string }) =>
    requestJson<{ items: AiModelView[]; error?: string }>("/api/ai/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    }),
  getAiCapabilities: () => requestJson<AiCapabilitiesView>("/api/ai/capabilities"),
  sendAiChat: (
    body: {
      messages: Array<{
        role: "user" | "assistant";
        content: string;
        images?: string[];
        hadImages?: boolean;
      }>;
      locale: Locale;
    },
    signal?: AbortSignal,
  ) =>
    requestJson<{
      reply: string;
      toolsUsed: string[];
      stagedProposalIds: string[];
      stagedProposals: StagedProposalView[];
      skippedDuplicates?: SkippedDuplicateView[];
    }>("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    }),
};
