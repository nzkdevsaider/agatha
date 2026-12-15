CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('credit', 'debit')),
  name TEXT NOT NULL,
  bank TEXT,
  network TEXT,
  last4 TEXT CHECK (last4 IS NULL OR (length(last4) = 4 AND last4 NOT GLOB '*[^0-9]*')),
  holder_name TEXT,
  expiry_month INTEGER CHECK (expiry_month IS NULL OR expiry_month BETWEEN 1 AND 12),
  expiry_year INTEGER,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cards_credit_account
  ON cards(account_id)
  WHERE kind = 'credit';

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  recurring_template_id TEXT NOT NULL UNIQUE REFERENCES recurring_templates(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL
);

ALTER TABLE recurring_templates ADD COLUMN card_id TEXT REFERENCES cards(id) ON DELETE RESTRICT;

ALTER TABLE transactions ADD COLUMN obligation_type_id TEXT REFERENCES obligation_types(id) ON DELETE RESTRICT;
ALTER TABLE transactions ADD COLUMN card_id TEXT REFERENCES cards(id) ON DELETE RESTRICT;
ALTER TABLE transactions ADD COLUMN subscription_id TEXT REFERENCES subscriptions(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_transactions_obligation_type ON transactions(obligation_type_id);
CREATE INDEX IF NOT EXISTS idx_transactions_card ON transactions(card_id);
CREATE INDEX IF NOT EXISTS idx_transactions_subscription ON transactions(subscription_id);

INSERT OR IGNORE INTO cards (id, kind, name, bank, network, last4, account_id, is_active, created_at)
SELECT
  'card-' || id,
  'credit',
  name,
  bank,
  provider,
  CASE WHEN last4 IS NOT NULL AND length(last4) = 4 AND last4 NOT GLOB '*[^0-9]*' THEN last4 END,
  id,
  1,
  created_at
FROM accounts
WHERE type = 'CreditCard';

UPDATE recurring_templates
SET card_id = (
  SELECT cards.id FROM cards
  WHERE cards.kind = 'credit'
    AND cards.account_id IN (recurring_templates.counterparty_account_id, recurring_templates.account_id)
)
WHERE card_id IS NULL
  AND obligation_type_id IN ('type-cards', 'type-subscriptions');

INSERT OR IGNORE INTO subscriptions (id, recurring_template_id, created_at)
SELECT 'sub-' || id, id, valid_from
FROM recurring_templates
WHERE obligation_type_id = 'type-subscriptions';

UPDATE transactions
SET
  obligation_type_id = (
    SELECT recurring_templates.obligation_type_id
    FROM cycle_obligations
    JOIN recurring_templates ON recurring_templates.id = cycle_obligations.recurring_template_id
    JOIN transactions AS paid ON paid.id = cycle_obligations.transaction_id
    WHERE paid.id = transactions.id
      OR (paid.transfer_group_id IS NOT NULL AND paid.transfer_group_id = transactions.transfer_group_id)
  ),
  card_id = (
    SELECT recurring_templates.card_id
    FROM cycle_obligations
    JOIN recurring_templates ON recurring_templates.id = cycle_obligations.recurring_template_id
    JOIN transactions AS paid ON paid.id = cycle_obligations.transaction_id
    WHERE paid.id = transactions.id
      OR (paid.transfer_group_id IS NOT NULL AND paid.transfer_group_id = transactions.transfer_group_id)
  ),
  subscription_id = (
    SELECT subscriptions.id
    FROM cycle_obligations
    JOIN subscriptions ON subscriptions.recurring_template_id = cycle_obligations.recurring_template_id
    JOIN transactions AS paid ON paid.id = cycle_obligations.transaction_id
    WHERE paid.id = transactions.id
      OR (paid.transfer_group_id IS NOT NULL AND paid.transfer_group_id = transactions.transfer_group_id)
  )
WHERE obligation_type_id IS NULL;

UPDATE transactions
SET
  card_id = COALESCE(
    (SELECT cards.id FROM cards WHERE cards.kind = 'credit' AND cards.account_id = transactions.account_id),
    (
      SELECT cards.id FROM transactions AS leg
      JOIN cards ON cards.kind = 'credit' AND cards.account_id = leg.account_id
      WHERE transactions.transfer_group_id IS NOT NULL
        AND leg.transfer_group_id = transactions.transfer_group_id
    )
  ),
  obligation_type_id = COALESCE(obligation_type_id, 'type-cards')
WHERE card_id IS NULL
  AND (
    account_id IN (SELECT account_id FROM cards WHERE kind = 'credit')
    OR transfer_group_id IN (
      SELECT transfer_group_id FROM transactions
      WHERE transfer_group_id IS NOT NULL
        AND account_id IN (SELECT account_id FROM cards WHERE kind = 'credit')
    )
  );
