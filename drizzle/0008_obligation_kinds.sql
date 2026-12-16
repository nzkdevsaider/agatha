INSERT OR IGNORE INTO obligation_types (id, slug, name, handler_kind, is_system, created_at)
VALUES ('type-accounts', 'accounts', 'Bank accounts', 'account', 1, '2026-01-01T00:00:00.000Z');

CREATE TEMP TABLE _obligation_kind_changes (
  template_id TEXT PRIMARY KEY,
  obligation_type_id TEXT NOT NULL
);

INSERT INTO _obligation_kind_changes (template_id, obligation_type_id)
SELECT id, 'type-accounts'
FROM recurring_templates
WHERE obligation_type_id = 'type-services'
  AND type = 'Transfer'
  AND card_id IS NULL
  AND counterparty_account_id IN (SELECT id FROM accounts WHERE type IN ('Checking', 'Savings'));

INSERT OR IGNORE INTO _obligation_kind_changes (template_id, obligation_type_id)
SELECT id, 'type-subscriptions'
FROM recurring_templates
WHERE id = 'tpl-smartfit'
  AND obligation_type_id = 'type-services';

UPDATE recurring_templates
SET obligation_type_id = (
  SELECT changes.obligation_type_id
  FROM _obligation_kind_changes AS changes
  WHERE changes.template_id = recurring_templates.id
)
WHERE id IN (SELECT template_id FROM _obligation_kind_changes);

INSERT OR IGNORE INTO subscriptions (id, recurring_template_id, created_at)
SELECT 'sub-' || recurring_templates.id, recurring_templates.id, recurring_templates.valid_from
FROM recurring_templates
JOIN _obligation_kind_changes AS changes ON changes.template_id = recurring_templates.id
WHERE changes.obligation_type_id = 'type-subscriptions';

CREATE TEMP TABLE _obligation_kind_transactions (
  transaction_id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL
);

INSERT OR IGNORE INTO _obligation_kind_transactions (transaction_id, template_id)
SELECT leg.id, cycle_obligations.recurring_template_id
FROM cycle_obligations
JOIN _obligation_kind_changes AS changes
  ON changes.template_id = cycle_obligations.recurring_template_id
JOIN transactions AS paid ON paid.id = cycle_obligations.transaction_id
JOIN transactions AS leg
  ON leg.id = paid.id
  OR (paid.transfer_group_id IS NOT NULL AND leg.transfer_group_id = paid.transfer_group_id);

UPDATE transactions
SET
  obligation_type_id = (
    SELECT changes.obligation_type_id
    FROM _obligation_kind_transactions AS affected
    JOIN _obligation_kind_changes AS changes ON changes.template_id = affected.template_id
    WHERE affected.transaction_id = transactions.id
  ),
  subscription_id = (
    SELECT subscriptions.id
    FROM _obligation_kind_transactions AS affected
    JOIN subscriptions ON subscriptions.recurring_template_id = affected.template_id
    WHERE affected.transaction_id = transactions.id
  )
WHERE id IN (SELECT transaction_id FROM _obligation_kind_transactions);

DROP TABLE _obligation_kind_transactions;
DROP TABLE _obligation_kind_changes;
