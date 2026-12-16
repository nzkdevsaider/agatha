CREATE TABLE IF NOT EXISTS banks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

INSERT OR IGNORE INTO banks (id, name, is_active, created_at)
SELECT 'bank-' || lower(hex(randomblob(6))), name, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM (
  SELECT trim(bank) AS name FROM accounts
  UNION
  SELECT trim(bank) AS name FROM cards
)
WHERE name IS NOT NULL AND name <> ''
ORDER BY name;
