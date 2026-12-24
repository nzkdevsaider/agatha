import {
  integer,
  primaryKey,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const ledgerMeta = sqliteTable("ledger_meta", {
  id: integer("id").primaryKey(),
  revision: integer("revision").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});

export const accounts = sqliteTable("accounts", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(), // Checking | Savings | CreditCard
  openingBalanceCents: integer("opening_balance_cents").notNull().default(0),
  provider: text("provider"),
  bank: text("bank"),
  accountNumber: text("account_number"),
  dueDay: integer("due_day"),
  closingDay: integer("closing_day"),
  monthlyInterestBps: integer("monthly_interest_bps"),
  createdAt: text("created_at").notNull(),
});

export const receiptAssets = sqliteTable("receipt_assets", {
  id: text("id").primaryKey(),
  sha256: text("sha256").notNull().unique(),
  mimeType: text("mime_type").notNull(),
  byteSize: integer("byte_size").notNull(),
  relativePath: text("relative_path").notNull(),
  originalName: text("original_name").notNull(),
  createdAt: text("created_at").notNull(),
});

export const transactions = sqliteTable("transactions", {
  id: text("id").primaryKey(),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "restrict" }),
  type: text("type").notNull(), // Income | RealExpense | Transfer | ReconciliationAdjustment
  amountCents: integer("amount_cents").notNull(),
  category: text("category").notNull(),
  description: text("description").notNull(),
  occurredOn: text("occurred_on").notNull(), // YYYY-MM-DD (America/Panama)
  postedOn: text("posted_on").notNull(),
  payCycleId: text("pay_cycle_id").notNull(), // YYYY-MM-Q15 | YYYY-MM-Q30
  transferGroupId: text("transfer_group_id"),
  operationId: text("operation_id"),
  reversesId: text("reverses_id"),
  replacesId: text("replaces_id"),
  receiptId: text("receipt_id").references(() => receiptAssets.id, { onDelete: "set null" }),
  externalFitId: text("external_fit_id"),
  obligationTypeId: text("obligation_type_id").references(() => obligationTypes.id, {
    onDelete: "restrict",
  }),
  cardId: text("card_id").references(() => cards.id, { onDelete: "restrict" }),
  subscriptionId: text("subscription_id").references(() => subscriptions.id, {
    onDelete: "restrict",
  }),
  createdAt: text("created_at").notNull(),
});

export const obligationTypes = sqliteTable("obligation_types", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  handlerKind: text("handler_kind").notNull().default("standard"), // standard | card | account
  isSystem: integer("is_system", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull(),
});

export const recurringTemplates = sqliteTable("recurring_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(), // RealExpense | Transfer
  category: text("category").notNull(),
  expectedCents: integer("expected_cents").notNull(),
  assignedCycle: text("assigned_cycle").notNull(), // Q15 | Q30
  dueDay: integer("due_day").notNull(),
  cadence: text("cadence").notNull(), // semi_monthly | monthly | annual
  dueMonth: integer("due_month"),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "restrict" }),
  counterpartyAccountId: text("counterparty_account_id").references(() => accounts.id, {
    onDelete: "restrict",
  }),
  obligationTypeId: text("obligation_type_id").references(() => obligationTypes.id, {
    onDelete: "restrict",
  }),
  cardId: text("card_id").references(() => cards.id, { onDelete: "restrict" }),
  maxGraceDays: integer("max_grace_days").notNull().default(0),
  validFrom: text("valid_from").notNull(),
  validTo: text("valid_to"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
});

export const cycleObligations = sqliteTable(
  "cycle_obligations",
  {
    id: text("id").primaryKey(),
    recurringTemplateId: text("recurring_template_id")
      .notNull()
      .references(() => recurringTemplates.id, { onDelete: "restrict" }),
    payCycleId: text("pay_cycle_id").notNull(),
    expectedCents: integer("expected_cents").notNull(),
    actualCents: integer("actual_cents"),
    dueDate: text("due_date").notNull(),
    status: text("status").notNull(), // Upcoming | Due | GracePeriod | Overdue | PaidUnverified | PaidWithProof | Reconciled
    transactionId: text("transaction_id").references(() => transactions.id, {
      onDelete: "set null",
    }),
    receiptId: text("receipt_id").references(() => receiptAssets.id, { onDelete: "set null" }),
    paidOn: text("paid_on"),
    tentativeDismissed: integer("tentative_dismissed", { mode: "boolean" })
      .notNull()
      .default(false),
  },
  (table) => [
    uniqueIndex("idx_cycle_obligations_template_cycle").on(
      table.recurringTemplateId,
      table.payCycleId,
    ),
  ],
);

export const carryoverRules = sqliteTable("carryover_rules", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  targetMonth: integer("target_month").notNull(), // e.g. 12
  targetHalf: text("target_half").notNull(), // Q15
  expectedCurrentCycleNetCents: integer("expected_current_cycle_net_cents").notNull(),
  expectedNextCycleReserveCents: integer("expected_next_cycle_reserve_cents").notNull(),
  releaseDay: integer("release_day").notNull(), // e.g. 30
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
});

export const ledgerCommits = sqliteTable("ledger_commits", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  operationId: text("operation_id").notNull().unique(),
  parentHash: text("parent_hash").notNull(),
  hash: text("hash").notNull(),
  snapshotId: text("snapshot_id"),
  obligationId: text("obligation_id"),
  obligationBefore: text("obligation_before"),
  createdAt: text("created_at").notNull(),
});

export const statementSnapshots = sqliteTable("statement_snapshots", {
  id: text("id").primaryKey(),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "restrict" }),
  statementClosingDate: text("statement_closing_date").notNull(),
  projectedDebtCents: integer("projected_debt_cents").notNull(),
  actualStatementDebtCents: integer("actual_statement_debt_cents").notNull(),
  deltaCents: integer("delta_cents").notNull(),
  adjustmentTransactionId: text("adjustment_transaction_id").references(() => transactions.id, {
    onDelete: "set null",
  }),
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
});

export const mutationProposals = sqliteTable("mutation_proposals", {
  id: text("id").primaryKey(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  source: text("source").notNull(), // ai | mobile_capture
  modelId: text("model_id"),
  summary: text("summary").notNull(),
  payloadJson: text("payload_json").notNull(),
  baseLedgerRevision: integer("base_ledger_revision").notNull(),
  baseStateHash: text("base_state_hash"),
  status: text("status").notNull(), // pending | approved | rejected | superseded
  committedTransactionId: text("committed_transaction_id").references(() => transactions.id, {
    onDelete: "set null",
  }),
  createdAt: text("created_at").notNull(),
  decidedAt: text("decided_at"),
});

export const auditEvents = sqliteTable("audit_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  traceId: text("trace_id").notNull(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  outcome: text("outcome").notNull().default("ok"), // ok | error
  entityType: text("entity_type"),
  entityId: text("entity_id"),
  detailsJson: text("details_json"),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  ledgerRevision: integer("ledger_revision").notNull(),
  beforeBalancesJson: text("before_balances_json").notNull(),
  afterBalancesJson: text("after_balances_json").notNull(),
  invariantCheckPassed: integer("invariant_check_passed", { mode: "boolean" }).notNull(),
  createdAt: text("created_at").notNull(),
});

export const cards = sqliteTable("cards", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(), // credit | debit
  description: text("description").notNull(),
  bank: text("bank"),
  network: text("network"),
  last4: text("last4"),
  holderName: text("holder_name"),
  expiryMonth: integer("expiry_month"),
  expiryYear: integer("expiry_year"),
  creditLimitCents: integer("credit_limit_cents"),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "restrict" }),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
});

export const subscriptions = sqliteTable("subscriptions", {
  id: text("id").primaryKey(),
  recurringTemplateId: text("recurring_template_id")
    .notNull()
    .unique()
    .references(() => recurringTemplates.id, { onDelete: "restrict" }),
  createdAt: text("created_at").notNull(),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    module: text("module").notNull(),
    key: text("key").notNull(),
    kind: text("kind").notNull(),
    severity: text("severity").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    paramsJson: text("params_json").notNull(),
    fieldsJson: text("fields_json").notNull(),
    actionsJson: text("actions_json").notNull(),
    thumbnailUrl: text("thumbnail_url"),
    origin: text("origin").notNull(),
    scheduledFor: text("scheduled_for").notNull(),
    deliveredAt: text("delivered_at"),
    readAt: text("read_at"),
    resolvedAt: text("resolved_at"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [unique().on(table.module, table.key)],
);

export const notificationDeliveries = sqliteTable(
  "notification_deliveries",
  {
    notificationId: text("notification_id")
      .notNull()
      .references(() => notifications.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(),
    status: text("status").notNull(),
    attempts: integer("attempts").notNull(),
    nextAttemptAt: text("next_attempt_at").notNull(),
    lastError: text("last_error"),
  },
  (table) => [primaryKey({ columns: [table.notificationId, table.channel] })],
);

export const categories = sqliteTable("categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
});

export const banks = sqliteTable("banks", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
});
