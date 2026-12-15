ALTER TABLE transactions ADD COLUMN external_fit_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_account_fitid
  ON transactions(account_id, external_fit_id)
  WHERE external_fit_id IS NOT NULL;
