CREATE TABLE IF NOT EXISTS obligation_types (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  handler_kind TEXT NOT NULL DEFAULT 'standard',
  is_system INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

INSERT OR IGNORE INTO obligation_types (id, slug, name, handler_kind, is_system, created_at)
VALUES
  ('type-services', 'services', 'Services', 'standard', 1, '2026-01-01T00:00:00.000Z'),
  ('type-subscriptions', 'subscriptions', 'Subscriptions', 'standard', 1, '2026-01-01T00:00:00.000Z'),
  ('type-cards', 'cards', 'Cards', 'card', 1, '2026-01-01T00:00:00.000Z');

ALTER TABLE recurring_templates
  ADD COLUMN obligation_type_id TEXT REFERENCES obligation_types(id) ON DELETE RESTRICT;

ALTER TABLE recurring_templates
  ADD COLUMN max_grace_days INTEGER NOT NULL DEFAULT 0;

UPDATE recurring_templates
SET obligation_type_id = CASE
  WHEN LOWER(category) IN ('subscriptions', 'ai', 'streaming') THEN 'type-subscriptions'
  WHEN LOWER(category) IN ('debt', 'credit_card', 'cards', 'bankfees')
    OR counterparty_account_id IN (SELECT id FROM accounts WHERE type = 'CreditCard') THEN 'type-cards'
  ELSE 'type-services'
END
WHERE obligation_type_id IS NULL;

ALTER TABLE cycle_obligations
  ADD COLUMN tentative_dismissed INTEGER NOT NULL DEFAULT 0;
