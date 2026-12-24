CREATE TABLE ledger_meta (
  id INTEGER PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  opening_balance_cents INTEGER NOT NULL DEFAULT 0,
  provider TEXT,
  bank TEXT,
  account_number TEXT,
  due_day INTEGER,
  closing_day INTEGER,
  monthly_interest_bps INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE receipt_assets (
  id TEXT PRIMARY KEY,
  sha256 TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  relative_path TEXT NOT NULL,
  original_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  type TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  occurred_on TEXT NOT NULL,
  posted_on TEXT NOT NULL,
  pay_cycle_id TEXT NOT NULL,
  transfer_group_id TEXT,
  receipt_id TEXT REFERENCES receipt_assets(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
, external_fit_id TEXT, obligation_type_id TEXT REFERENCES obligation_types(id) ON DELETE RESTRICT, card_id TEXT REFERENCES cards(id) ON DELETE RESTRICT, subscription_id TEXT REFERENCES subscriptions(id) ON DELETE RESTRICT, operation_id TEXT, reverses_id TEXT, replaces_id TEXT);

CREATE TABLE recurring_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  category TEXT NOT NULL,
  expected_cents INTEGER NOT NULL,
  assigned_cycle TEXT NOT NULL,
  due_day INTEGER NOT NULL,
  cadence TEXT NOT NULL,
  due_month INTEGER,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  counterparty_account_id TEXT REFERENCES accounts(id) ON DELETE RESTRICT,
  valid_from TEXT NOT NULL,
  valid_to TEXT,
  is_active INTEGER NOT NULL DEFAULT 1
, obligation_type_id TEXT REFERENCES obligation_types(id) ON DELETE RESTRICT, max_grace_days INTEGER NOT NULL DEFAULT 0, card_id TEXT REFERENCES cards(id) ON DELETE RESTRICT);

CREATE TABLE cycle_obligations (
  id TEXT PRIMARY KEY,
  recurring_template_id TEXT NOT NULL REFERENCES recurring_templates(id) ON DELETE RESTRICT,
  pay_cycle_id TEXT NOT NULL,
  expected_cents INTEGER NOT NULL,
  actual_cents INTEGER,
  due_date TEXT NOT NULL,
  status TEXT NOT NULL,
  transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
  receipt_id TEXT REFERENCES receipt_assets(id) ON DELETE SET NULL,
  paid_on TEXT
, tentative_dismissed INTEGER NOT NULL DEFAULT 0);

CREATE TABLE carryover_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  target_month INTEGER NOT NULL,
  target_half TEXT NOT NULL,
  expected_current_cycle_net_cents INTEGER NOT NULL,
  expected_next_cycle_reserve_cents INTEGER NOT NULL,
  release_day INTEGER NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE statement_snapshots (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  statement_closing_date TEXT NOT NULL,
  projected_debt_cents INTEGER NOT NULL,
  actual_statement_debt_cents INTEGER NOT NULL,
  delta_cents INTEGER NOT NULL,
  adjustment_transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE mutation_proposals (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,
  model_id TEXT,
  summary TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  base_ledger_revision INTEGER NOT NULL,
  status TEXT NOT NULL,
  committed_transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  decided_at TEXT
, base_state_hash TEXT);

CREATE TABLE audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trace_id TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  ledger_revision INTEGER NOT NULL,
  before_balances_json TEXT NOT NULL,
  after_balances_json TEXT NOT NULL,
  invariant_check_passed INTEGER NOT NULL,
  created_at TEXT NOT NULL
, outcome TEXT NOT NULL DEFAULT 'ok', entity_type TEXT, entity_id TEXT, details_json TEXT, error_code TEXT, error_message TEXT);

CREATE TABLE obligation_types (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  handler_kind TEXT NOT NULL DEFAULT 'standard',
  is_system INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE cards (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('credit', 'debit')),
  description TEXT NOT NULL,
  bank TEXT,
  network TEXT,
  last4 TEXT CHECK (last4 IS NULL OR (length(last4) = 4 AND last4 NOT GLOB '*[^0-9]*')),
  holder_name TEXT,
  expiry_month INTEGER CHECK (expiry_month IS NULL OR expiry_month BETWEEN 1 AND 12),
  expiry_year INTEGER,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
, credit_limit_cents INTEGER
  CHECK (credit_limit_cents IS NULL OR credit_limit_cents >= 0));

CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY,
  recurring_template_id TEXT NOT NULL UNIQUE REFERENCES recurring_templates(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  module TEXT NOT NULL,
  key TEXT NOT NULL,
  kind TEXT NOT NULL,
  severity TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  params_json TEXT NOT NULL,
  fields_json TEXT NOT NULL,
  actions_json TEXT NOT NULL,
  thumbnail_url TEXT,
  origin TEXT NOT NULL,
  scheduled_for TEXT NOT NULL,
  delivered_at TEXT,
  read_at TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (module, key)
);

CREATE TABLE notification_deliveries (
  notification_id TEXT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL,
  next_attempt_at TEXT NOT NULL,
  last_error TEXT,
  PRIMARY KEY (notification_id, channel)
);

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE banks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE ledger_commits (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  operation_id TEXT NOT NULL UNIQUE,
  parent_hash TEXT NOT NULL,
  hash TEXT NOT NULL,
  snapshot_id TEXT,
  obligation_id TEXT,
  obligation_before TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_transactions_pay_cycle ON transactions(pay_cycle_id);

CREATE INDEX idx_transactions_transfer_group ON transactions(transfer_group_id);

CREATE UNIQUE INDEX idx_cycle_obligations_template_cycle
  ON cycle_obligations(recurring_template_id, pay_cycle_id);

CREATE INDEX idx_audit_events_created_at ON audit_events(created_at DESC);

CREATE INDEX idx_audit_events_actor_outcome ON audit_events(actor, outcome);

CREATE UNIQUE INDEX idx_transactions_account_fitid
  ON transactions(account_id, external_fit_id)
  WHERE external_fit_id IS NOT NULL;

CREATE UNIQUE INDEX idx_cards_credit_account
  ON cards(account_id)
  WHERE kind = 'credit';

CREATE INDEX idx_transactions_obligation_type ON transactions(obligation_type_id);

CREATE INDEX idx_transactions_card ON transactions(card_id);

CREATE INDEX idx_transactions_subscription ON transactions(subscription_id);

INSERT INTO obligation_types (id, slug, name, handler_kind, is_system, created_at)
VALUES
  ('type-services', 'services', 'Services', 'standard', 1, '2026-01-01T00:00:00.000Z'),
  ('type-subscriptions', 'subscriptions', 'Subscriptions', 'standard', 1, '2026-01-01T00:00:00.000Z'),
  ('type-cards', 'cards', 'Cards', 'card', 1, '2026-01-01T00:00:00.000Z'),
  ('type-accounts', 'accounts', 'Bank accounts', 'account', 1, '2026-01-01T00:00:00.000Z');
