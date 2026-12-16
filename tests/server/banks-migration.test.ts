import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runSqlMigrations } from "../../src/db/client";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "drizzle");
const NEW_MIGRATION = "0010_banks.sql";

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
    INSERT INTO accounts (id, name, type, opening_balance_cents, bank, created_at) VALUES
      ('acc-checking', 'Checking', 'Checking', 100000, 'Banco General', '${now}'),
      ('acc-savings', 'Savings', 'Savings', 5000, ' banco general ', '${now}'),
      ('acc-cash', 'Cash', 'Checking', 0, NULL, '${now}'),
      ('acc-blank', 'Blank', 'Checking', 0, '   ', '${now}'),
      ('acc-card', 'Visa', 'CreditCard', 0, 'Banistmo', '${now}');

    INSERT INTO cards (id, kind, description, bank, last4, account_id, is_active, created_at) VALUES
      ('card-1', 'credit', '', 'Banistmo', '1234', 'acc-card', 1, '${now}'),
      ('card-2', 'debit', '', 'Global Bank', '9876', 'acc-checking', 1, '${now}');

    INSERT INTO transactions
      (id, account_id, type, amount_cents, category, description, occurred_on, posted_on, pay_cycle_id, created_at) VALUES
      ('tx-1', 'acc-checking', 'Income', 90000, 'Ingresos', 'Payroll', '2026-12-15', '2026-12-15', '2026-12-Q15', '${now}');
  `);
}

const ledgerFingerprint = (sqlite: Database) =>
  sqlite
    .query(
      "SELECT id, account_id, type, amount_cents, category, occurred_on FROM transactions ORDER BY id",
    )
    .all();

const accountFingerprint = (sqlite: Database) =>
  sqlite.query("SELECT id, name, bank FROM accounts ORDER BY id").all();

function applyNewMigration(sqlite: Database, partialDir: string) {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, NEW_MIGRATION), path.join(partialDir, NEW_MIGRATION));
  return runSqlMigrations(sqlite, partialDir);
}

describe("migration 0010 banks", () => {
  test("backfills one bank per distinct non-empty name of accounts and cards without touching existing rows", () => {
    const { sqlite, partialDir } = openWithMigrationsBefore(NEW_MIGRATION);
    seedLegacyRows(sqlite);
    const ledgerBefore = ledgerFingerprint(sqlite);
    const accountsBefore = accountFingerprint(sqlite);

    expect(applyNewMigration(sqlite, partialDir)).toEqual([NEW_MIGRATION]);

    const banks = sqlite
      .query<{ name: string; is_active: number }, []>(
        "SELECT name, is_active FROM banks ORDER BY name COLLATE NOCASE",
      )
      .all();
    expect(banks.map((row) => row.name.toLowerCase())).toEqual([
      "banco general",
      "banistmo",
      "global bank",
    ]);
    expect(banks.every((row) => row.is_active === 1)).toBe(true);
    expect(ledgerFingerprint(sqlite)).toEqual(ledgerBefore);
    expect(accountFingerprint(sqlite)).toEqual(accountsBefore);
    expect(sqlite.query("PRAGMA foreign_key_check").all()).toEqual([]);
  });

  test("bank names are unique ignoring case", () => {
    const { sqlite, partialDir } = openWithMigrationsBefore(NEW_MIGRATION);
    applyNewMigration(sqlite, partialDir);
    sqlite.run("INSERT INTO banks (id, name, created_at) VALUES ('b1', 'Banistmo', 'now')");
    expect(() =>
      sqlite.run("INSERT INTO banks (id, name, created_at) VALUES ('b2', 'banistmo', 'now')"),
    ).toThrow();
  });
});
