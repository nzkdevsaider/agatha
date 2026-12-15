export interface AccountView {
  id: string;
  name: string;
  type: "Checking" | "Savings" | "CreditCard";
  balanceCents: number;
  provider: string | null;
  bank: string | null;
  last4: string | null;
  dueDay: number | null;
  closingDay: number | null;
  monthlyInterestBps: number | null;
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
  status: "Upcoming" | "Due" | "PaidUnverified" | "PaidWithProof" | "Reconciled";
  hasReceipt: boolean;
  transactionId: string | null;
  receiptId: string | null;
  paidOn: string | null;
  accountId: string;
  counterpartyAccountId: string | null;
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

export interface DashboardView {
  today: string;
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
  creditCard: {
    accountId: string;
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
  } | null;
  leaks: LeakView[];
  pendingProposals: number;
  forecast: ForecastRowView[];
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
  createdAt: string;
}

export interface ProposalView {
  id: string;
  idempotencyKey: string;
  source: "ai" | "mobile_capture";
  modelId: string | null;
  summary: string;
  baseLedgerRevision: number;
  status: "pending" | "approved" | "rejected";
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

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
    throw new Error(errBody.message ?? errBody.error ?? `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export const api = {
  getDashboard: (params?: { payCycleId?: string; today?: string }) => {
    const qs = new URLSearchParams();
    if (params?.payCycleId) qs.set("payCycleId", params.payCycleId);
    if (params?.today) qs.set("today", params.today);
    const query = qs.toString();
    return requestJson<DashboardView>(`/api/dashboard${query ? `?${query}` : ""}`);
  },
  getTransactions: (params?: { payCycleId?: string; type?: string }) => {
    const qs = new URLSearchParams();
    if (params?.payCycleId) qs.set("payCycleId", params.payCycleId);
    if (params?.type) qs.set("type", params.type);
    qs.set("limit", "50");
    return requestJson<{ total: number; items: TransactionRowView[] }>(
      `/api/transactions?${qs.toString()}`,
    );
  },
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
  getProposals: () => requestJson<{ items: ProposalView[] }>("/api/proposals"),
  approveProposal: (proposalId: string, expectedRevision?: number) =>
    requestJson(`/api/proposals/${proposalId}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(expectedRevision !== undefined ? { expectedRevision } : {}),
    }),
  rejectProposal: (proposalId: string) =>
    requestJson(`/api/proposals/${proposalId}/reject`, { method: "POST" }),
  triggerBackup: () => requestJson<{ snapshotDir: string }>("/api/backup", { method: "POST" }),
};
