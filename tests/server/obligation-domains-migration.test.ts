import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runSqlMigrations } from "../../src/db/client";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "drizzle");
const NEW_MIGRATION = "0004_cards_subscriptions.sql";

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
    INSERT INTO accounts (id, name, type, opening_balance_cents, provider, bank, last4, created_at) VALUES
      ('acc-checking', 'Checking', 'Checking', 100000, NULL, NULL, NULL, '${now}'),
      ('acc-credit', 'Visa Banistmo', 'CreditCard', 0, 'visa', 'Banistmo', '4242', '${now}');

    INSERT INTO recurring_templates
      (id, name, type, category, expected_cents, assigned_cycle, due_day, cadence, account_id,
       counterparty_account_id, obligation_type_id, max_grace_days, valid_from, is_active) VALUES
      ('tpl-cc', 'Card payment', 'Transfer', 'Debt', 5000, 'Q15', 15, 'monthly', 'acc-checking', 'acc-credit', 'type-cards', 0, '2026-11-01', 1),
      ('tpl-sub', 'Streaming', 'RealExpense', 'Subscriptions', 1500, 'Q15', 5, 'monthly', 'acc-credit', NULL, 'type-subscriptions', 0, '2026-11-01', 1),
      ('tpl-power', 'Electricity', 'RealExpense', 'Utilities', 4000, 'Q30', 20, 'monthly', 'acc-checking', NULL, 'type-services', 0, '2026-11-01', 1);

    INSERT INTO transactions
      (id, account_id, type, amount_cents, category, description, occurred_on, posted_on, pay_cycle_id, transfer_group_id, created_at) VALUES
      ('tx-pay-a', 'acc-checking', 'Transfer', -5000, 'Debt', 'Card payment', '2026-12-01', '2026-12-01', '2026-12-Q15', 'grp-1', '${now}'),
      ('tx-pay-b', 'acc-credit', 'Transfer', 5000, 'Debt', 'Card payment', '2026-12-01', '2026-12-01', '2026-12-Q15', 'grp-1', '${now}'),
      ('tx-sub', 'acc-credit', 'RealExpense', -1500, 'Subscriptions', 'Streaming', '2026-12-05', '2026-12-05', '2026-12-Q15', NULL, '${now}'),
      ('tx-purchase', 'acc-credit', 'RealExpense', -2000, 'Groceries', 'Market', '2026-12-06', '2026-12-06', '2026-12-Q15', NULL, '${now}'),
      ('tx-cash', 'acc-checking', 'RealExpense', -800, 'Groceries', 'Bakery', '2026-12-06', '2026-12-06', '2026-12-Q15', NULL, '${now}'),
      ('tx-manual-a', 'acc-checking', 'Transfer', -3000, 'Debt', 'Extra card payment', '2026-12-07', '2026-12-07', '2026-12-Q15', 'grp-2', '${now}'),
      ('tx-manual-b', 'acc-credit', 'Transfer', 3000, 'Debt', 'Extra card payment', '2026-12-07', '2026-12-07', '2026-12-Q15', 'grp-2', '${now}');

    INSERT INTO cycle_obligations
      (id, recurring_template_id, pay_cycle_id, expected_cents, actual_cents, due_date, status, transaction_id, paid_on) VALUES
      ('ob-cc', 'tpl-cc', '2026-12-Q15', 5000, 5000, '2026-12-15', 'PaidUnverified', 'tx-pay-a', '2026-12-01'),
      ('ob-sub', 'tpl-sub', '2026-12-Q15', 1500, 1500, '2026-12-05', 'PaidUnverified', 'tx-sub', '2026-12-05'),
      ('ob-power', 'tpl-power', '2026-12-Q30', 4000, NULL, '2026-12-20', 'Upcoming', NULL, NULL);
  `);
}

describe("migration 0004 cards and subscriptions", () => {
  test("backfills cards, subscriptions and transaction links without losing rows", () => {
    const { sqlite, partialDir } = openWithMigrationsBefore(NEW_MIGRATION);
    seedLegacyRows(sqlite);
    const countsBefore = sqlite
      .query<{ total: number }, []>(
        "SELECT (SELECT COUNT(*) FROM transactions) + (SELECT COUNT(*) FROM recurring_templates) + (SELECT COUNT(*) FROM cycle_obligations) AS total",
      )
      .get();

    fs.copyFileSync(path.join(MIGRATIONS_DIR, NEW_MIGRATION), path.join(partialDir, NEW_MIGRATION));
    expect(runSqlMigrations(sqlite, partialDir)).toEqual([NEW_MIGRATION]);

    expect(
      sqlite.query("SELECT id, kind, name, bank, network, last4, account_id FROM cards").all(),
    ).toEqual([
      {
        id: "card-acc-credit",
        kind: "credit",
        name: "Visa Banistmo",
        bank: "Banistmo",
        network: "visa",
        last4: "4242",
        account_id: "acc-credit",
      },
    ]);
    expect(sqlite.query("SELECT id, card_id FROM recurring_templates ORDER BY id").all()).toEqual([
      { id: "tpl-cc", card_id: "card-acc-credit" },
      { id: "tpl-power", card_id: null },
      { id: "tpl-sub", card_id: "card-acc-credit" },
    ]);
    expect(sqlite.query("SELECT id, recurring_template_id FROM subscriptions").all()).toEqual([
      { id: "sub-tpl-sub", recurring_template_id: "tpl-sub" },
    ]);
    expect(
      sqlite
        .query(
          "SELECT id, obligation_type_id, card_id, subscription_id FROM transactions ORDER BY id",
        )
        .all(),
    ).toEqual([
      { id: "tx-cash", obligation_type_id: null, card_id: null, subscription_id: null },
      {
        id: "tx-manual-a",
        obligation_type_id: "type-cards",
        card_id: "card-acc-credit",
        subscription_id: null,
      },
      {
        id: "tx-manual-b",
        obligation_type_id: "type-cards",
        card_id: "card-acc-credit",
        subscription_id: null,
      },
      {
        id: "tx-pay-a",
        obligation_type_id: "type-cards",
        card_id: "card-acc-credit",
        subscription_id: null,
      },
      {
        id: "tx-pay-b",
        obligation_type_id: "type-cards",
        card_id: "card-acc-credit",
        subscription_id: null,
      },
      {
        id: "tx-purchase",
        obligation_type_id: "type-cards",
        card_id: "card-acc-credit",
        subscription_id: null,
      },
      {
        id: "tx-sub",
        obligation_type_id: "type-subscriptions",
        card_id: "card-acc-credit",
        subscription_id: "sub-tpl-sub",
      },
    ]);
    const countsAfter = sqlite
      .query<{ total: number }, []>(
        "SELECT (SELECT COUNT(*) FROM transactions) + (SELECT COUNT(*) FROM recurring_templates) + (SELECT COUNT(*) FROM cycle_obligations) AS total",
      )
      .get();
    expect(countsAfter).toEqual(countsBefore);
    expect(sqlite.query("PRAGMA foreign_key_check").all()).toEqual([]);
    sqlite.close();
  });
});
