import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runSqlMigrations } from "../../src/db/client";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "drizzle");
const NEW_MIGRATION = "0009_categories.sql";

let tempDir: string | null = null;

afterEach(() => {
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  tempDir = null;
});

function openWithMigrationsBefore(newMigration: string) {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agatha-migration-"));
  const partialDir = path.join(tempDir, "drizzle");
  fs.mkdirSync(partialDir);
  for (const file of fs.readdirSync(MIGRATIONS_DIR).filter((name) => name.endsWith(".sql"))) {
    if (file < newMigration)
      fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(partialDir, file));
  }
  const sqlite = new Database(":memory:");
  sqlite.run("PRAGMA foreign_keys = ON");
  runSqlMigrations(sqlite, partialDir);
  return { sqlite, partialDir };
}

function seedLegacyRows(sqlite: Database) {
  const now = "2026-12-01T12:00:00.000Z";
  sqlite.run(`
    INSERT INTO accounts (id, name, type, opening_balance_cents, created_at) VALUES
      ('acc-checking', 'Checking', 'Checking', 100000, '${now}');

    INSERT INTO recurring_templates
      (id, name, type, category, expected_cents, assigned_cycle, due_day, cadence, account_id,
       obligation_type_id, max_grace_days, valid_from, is_active) VALUES
      ('tpl-gym', 'Gym', 'RealExpense', 'Health', 2888, 'Q15', 20, 'monthly', 'acc-checking', 'type-services', 0, '2026-01-01', 1),
      ('tpl-power', 'Electricity', 'RealExpense', 'Utilities', 4000, 'Q30', 30, 'monthly', 'acc-checking', 'type-services', 0, '2026-01-01', 1);

    INSERT INTO transactions
      (id, account_id, type, amount_cents, category, description, occurred_on, posted_on, pay_cycle_id, created_at) VALUES
      ('tx-1', 'acc-checking', 'RealExpense', -4000, 'Utilities', 'Electricity', '2026-12-20', '2026-12-20', '2026-12-Q15', '${now}'),
      ('tx-2', 'acc-checking', 'RealExpense', -900, 'utilities', 'Water', '2026-12-21', '2026-12-21', '2026-12-Q15', '${now}'),
      ('tx-3', 'acc-checking', 'Income', 90000, 'Ingresos', 'Payroll', '2026-12-15', '2026-12-15', '2026-12-Q15', '${now}');
  `);
}

const ledgerFingerprint = (sqlite: Database) =>
  sqlite
    .query(
      "SELECT id, account_id, type, amount_cents, category, occurred_on FROM transactions ORDER BY id",
    )
    .all();

describe("migration 0009 categories", () => {
  test("backfills one category per distinct name of transactions and templates without touching the ledger", () => {
    const { sqlite, partialDir } = openWithMigrationsBefore(NEW_MIGRATION);
    seedLegacyRows(sqlite);
    const ledgerBefore = ledgerFingerprint(sqlite);

    fs.copyFileSync(path.join(MIGRATIONS_DIR, NEW_MIGRATION), path.join(partialDir, NEW_MIGRATION));
    expect(runSqlMigrations(sqlite, partialDir)).toEqual([NEW_MIGRATION]);

    const names = sqlite
      .query<{ name: string; is_active: number }, []>(
        "SELECT name, is_active FROM categories ORDER BY name COLLATE NOCASE",
      )
      .all();
    expect(names.map((row) => row.name.toLowerCase())).toEqual(["health", "ingresos", "utilities"]);
    expect(names.every((row) => row.is_active === 1)).toBe(true);
    expect(ledgerFingerprint(sqlite)).toEqual(ledgerBefore);
    expect(sqlite.query("PRAGMA foreign_key_check").all()).toEqual([]);
  });

  test("category names are unique ignoring case", () => {
    const { sqlite, partialDir } = openWithMigrationsBefore(NEW_MIGRATION);
    fs.copyFileSync(path.join(MIGRATIONS_DIR, NEW_MIGRATION), path.join(partialDir, NEW_MIGRATION));
    runSqlMigrations(sqlite, partialDir);
    sqlite.run("INSERT INTO categories (id, name, created_at) VALUES ('c1', 'Food', 'now')");
    expect(() =>
      sqlite.run("INSERT INTO categories (id, name, created_at) VALUES ('c2', 'food', 'now')"),
    ).toThrow();
  });
});
