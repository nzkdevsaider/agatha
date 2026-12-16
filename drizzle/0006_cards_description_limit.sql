ALTER TABLE cards RENAME COLUMN name TO description;

ALTER TABLE cards ADD COLUMN credit_limit_cents INTEGER
  CHECK (credit_limit_cents IS NULL OR credit_limit_cents >= 0);
