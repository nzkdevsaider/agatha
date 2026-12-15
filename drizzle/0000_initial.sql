CREATE TABLE IF NOT EXISTS ledger_meta (
  id INTEGER PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  opening_balance_cents INTEGER NOT NULL DEFAULT 0,
  provider TEXT,
  bank TEXT,
  last4 TEXT,
  due_day INTEGER,
  closing_day INTEGER,
  monthly_interest_bps INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS receipt_assets (
  id TEXT PRIMARY KEY,
  sha256 TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  relative_path TEXT NOT NULL,
  original_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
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
);

CREATE INDEX IF NOT EXISTS idx_transactions_pay_cycle ON transactions(pay_cycle_id);
CREATE INDEX IF NOT EXISTS idx_transactions_transfer_group ON transactions(transfer_group_id);

CREATE TABLE IF NOT EXISTS recurring_templates (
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
);

CREATE TABLE IF NOT EXISTS cycle_obligations (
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
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cycle_obligations_template_cycle
  ON cycle_obligations(recurring_template_id, pay_cycle_id);

CREATE TABLE IF NOT EXISTS carryover_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  target_month INTEGER NOT NULL,
  target_half TEXT NOT NULL,
  expected_current_cycle_net_cents INTEGER NOT NULL,
  expected_next_cycle_reserve_cents INTEGER NOT NULL,
  release_day INTEGER NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS statement_snapshots (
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

CREATE TABLE IF NOT EXISTS mutation_proposals (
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
);

CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trace_id TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  ledger_revision INTEGER NOT NULL,
  before_balances_json TEXT NOT NULL,
  after_balances_json TEXT NOT NULL,
  invariant_check_passed INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
