CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

INSERT OR IGNORE INTO categories (id, name, is_active, created_at)
SELECT 'cat-' || lower(hex(randomblob(6))), name, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM (
  SELECT trim(category) AS name FROM transactions
  UNION
  SELECT trim(category) AS name FROM recurring_templates
)
WHERE name <> ''
ORDER BY name;
