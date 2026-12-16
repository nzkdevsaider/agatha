import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runSqlMigrations } from "../../src/db/client";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "drizzle");
const NEW_MIGRATION = "0008_obligation_kinds.sql";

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

function seedLegacyRows(
  sqlite: Database,
  options: { withSmartFit: boolean } = { withSmartFit: true },
) {
  const now = "2026-12-01T12:00:00.000Z";
  sqlite.run(`
    INSERT INTO accounts (id, name, type, opening_balance_cents, provider, bank, last4, created_at) VALUES
      ('acc-checking', 'Checking', 'Checking', 100000, NULL, NULL, NULL, '${now}'),
      ('acc-savings', 'Savings', 'Savings', 50000, NULL, NULL, NULL, '${now}'),
      ('acc-credit', 'Visa Banistmo', 'CreditCard', 0, 'visa', 'Banistmo', '4242', '${now}');

    INSERT INTO cards (id, kind, description, bank, network, last4, account_id, is_active, created_at)
    VALUES ('card-acc-credit', 'credit', 'Visa', 'Banistmo', 'visa', '4242', 'acc-credit', 1, '${now}');

    INSERT INTO recurring_templates
      (id, name, type, category, expected_cents, assigned_cycle, due_day, cadence, account_id,
       counterparty_account_id, obligation_type_id, card_id, max_grace_days, valid_from, is_active) VALUES
      ('tpl-savings', 'Savings transfer', 'Transfer', 'Savings', 4000, 'Q15', 15, 'monthly', 'acc-checking', 'acc-savings', 'type-services', NULL, 0, '2026-01-01', 1),
      ('tpl-power', 'Electricity', 'RealExpense', 'Utilities', 4000, 'Q30', 30, 'monthly', 'acc-checking', NULL, 'type-services', NULL, 0, '2026-01-01', 1),
      ('tpl-to-credit', 'Odd transfer', 'Transfer', 'Debt', 1000, 'Q15', 15, 'monthly', 'acc-checking', 'acc-credit', 'type-services', NULL, 0, '2026-01-01', 1),
      ('tpl-cc', 'Card payment', 'Transfer', 'Debt', 5000, 'Q15', 15, 'monthly', 'acc-checking', 'acc-credit', 'type-cards', 'card-acc-credit', 0, '2026-01-01', 1)
      ${
        options.withSmartFit
          ? ", ('tpl-smartfit', 'Smart Fit Gym', 'RealExpense', 'Health', 2888, 'Q15', 20, 'monthly', 'acc-checking', NULL, 'type-services', NULL, 0, '2026-01-01', 1)"
          : ""
      };

    INSERT INTO transactions
      (id, account_id, type, amount_cents, category, description, occurred_on, posted_on, pay_cycle_id, transfer_group_id, obligation_type_id, created_at) VALUES
      ('tx-sav-a', 'acc-checking', 'Transfer', -4000, 'Savings', 'Savings transfer', '2026-12-15', '2026-12-15', '2026-12-Q15', 'grp-sav', 'type-services', '${now}'),
      ('tx-sav-b', 'acc-savings', 'Transfer', 4000, 'Savings', 'Savings transfer', '2026-12-15', '2026-12-15', '2026-12-Q15', 'grp-sav', 'type-services', '${now}'),
      ('tx-power', 'acc-checking', 'RealExpense', -4000, 'Utilities', 'Electricity', '2026-12-20', '2026-12-20', '2026-12-Q15', NULL, 'type-services', '${now}'),
      ('tx-manual-a', 'acc-checking', 'Transfer', -700, 'Savings', 'Manual save', '2026-12-10', '2026-12-10', '2026-12-Q15', 'grp-manual', NULL, '${now}'),
      ('tx-manual-b', 'acc-savings', 'Transfer', 700, 'Savings', 'Manual save', '2026-12-10', '2026-12-10', '2026-12-Q15', 'grp-manual', NULL, '${now}'),
      ('tx-cc-a', 'acc-checking', 'Transfer', -5000, 'Debt', 'Card payment', '2026-12-05', '2026-12-05', '2026-12-Q15', 'grp-cc', 'type-cards', '${now}'),
      ('tx-cc-b', 'acc-credit', 'Transfer', 5000, 'Debt', 'Card payment', '2026-12-05', '2026-12-05', '2026-12-Q15', 'grp-cc', 'type-cards', '${now}')
      ${
        options.withSmartFit
          ? `, ('tx-smartfit', 'acc-checking', 'RealExpense', -2888, 'Health', 'Smart Fit Gym', '2026-12-20', '2026-12-20', '2026-12-Q15', NULL, 'type-services', '${now}')`
          : ""
      };

    INSERT INTO cycle_obligations
      (id, recurring_template_id, pay_cycle_id, expected_cents, actual_cents, due_date, status, transaction_id, paid_on) VALUES
      ('ob-sav', 'tpl-savings', '2026-12-Q15', 4000, 4000, '2026-12-15', 'PaidUnverified', 'tx-sav-a', '2026-12-15'),
      ('ob-sav-next', 'tpl-savings', '2026-12-Q30', 4000, NULL, '2026-12-30', 'Upcoming', NULL, NULL),
      ('ob-power', 'tpl-power', '2026-12-Q30', 4000, 4000, '2026-12-30', 'PaidUnverified', 'tx-power', '2026-12-20'),
      ('ob-cc', 'tpl-cc', '2026-12-Q15', 5000, 5000, '2026-12-15', 'PaidUnverified', 'tx-cc-a', '2026-12-05')
      ${
        options.withSmartFit
          ? ", ('ob-smartfit', 'tpl-smartfit', '2026-12-Q15', 2888, 2888, '2026-12-20', 'PaidUnverified', 'tx-smartfit', '2026-12-20')"
          : ""
      };
  `);
}

const ledgerFingerprint = (sqlite: Database) =>
  sqlite
    .query(
      "SELECT id, account_id, type, amount_cents, occurred_on, posted_on, pay_cycle_id, transfer_group_id FROM transactions ORDER BY id",
    )
    .all();

const links = (sqlite: Database) =>
  sqlite
    .query(
      "SELECT id, obligation_type_id AS type, card_id AS card, subscription_id AS sub FROM transactions ORDER BY id",
    )
    .all();

describe("migration 0008 obligation kinds", () => {
  test("adds the bank accounts type", () => {
    const { sqlite, partialDir } = openWithMigrationsBefore(NEW_MIGRATION);
    fs.copyFileSync(path.join(MIGRATIONS_DIR, NEW_MIGRATION), path.join(partialDir, NEW_MIGRATION));
    expect(runSqlMigrations(sqlite, partialDir)).toEqual([NEW_MIGRATION]);
    expect(
      sqlite
        .query(
          "SELECT id, slug, name, handler_kind AS handlerKind, is_system AS isSystem FROM obligation_types WHERE id = 'type-accounts'",
        )
        .get(),
    ).toEqual({
      id: "type-accounts",
      slug: "accounts",
      name: "Bank accounts",
      handlerKind: "account",
      isSystem: 1,
    });
  });

  test("moves savings transfers to bank accounts and Smart Fit to subscriptions, re-tagging their history", () => {
    const { sqlite, partialDir } = openWithMigrationsBefore(NEW_MIGRATION);
    seedLegacyRows(sqlite);
    const ledgerBefore = ledgerFingerprint(sqlite);
    const sumBefore = sqlite
      .query<{ total: number; rows: number }, []>(
        "SELECT SUM(amount_cents) AS total, COUNT(*) AS rows FROM transactions",
      )
      .get();
    const templatesBefore = sqlite
      .query(
        "SELECT id, type, account_id, counterparty_account_id, expected_cents, due_day FROM recurring_templates ORDER BY id",
      )
      .all();

    fs.copyFileSync(path.join(MIGRATIONS_DIR, NEW_MIGRATION), path.join(partialDir, NEW_MIGRATION));
    expect(runSqlMigrations(sqlite, partialDir)).toEqual([NEW_MIGRATION]);

    expect(
      sqlite
        .query(
          "SELECT id, obligation_type_id AS type, card_id AS card FROM recurring_templates ORDER BY id",
        )
        .all(),
    ).toEqual([
      { id: "tpl-cc", type: "type-cards", card: "card-acc-credit" },
      { id: "tpl-power", type: "type-services", card: null },
      { id: "tpl-savings", type: "type-accounts", card: null },
      { id: "tpl-smartfit", type: "type-subscriptions", card: null },
      { id: "tpl-to-credit", type: "type-services", card: null },
    ]);
    expect(
      sqlite.query("SELECT id, recurring_template_id AS templateId FROM subscriptions").all(),
    ).toEqual([{ id: "sub-tpl-smartfit", templateId: "tpl-smartfit" }]);

    expect(links(sqlite)).toEqual([
      { id: "tx-cc-a", type: "type-cards", card: null, sub: null },
      { id: "tx-cc-b", type: "type-cards", card: null, sub: null },
      { id: "tx-manual-a", type: null, card: null, sub: null },
      { id: "tx-manual-b", type: null, card: null, sub: null },
      { id: "tx-power", type: "type-services", card: null, sub: null },
      { id: "tx-sav-a", type: "type-accounts", card: null, sub: null },
      { id: "tx-sav-b", type: "type-accounts", card: null, sub: null },
      { id: "tx-smartfit", type: "type-subscriptions", card: null, sub: "sub-tpl-smartfit" },
    ]);

    expect(ledgerFingerprint(sqlite)).toEqual(ledgerBefore);
    expect(
      sqlite
        .query<{ total: number; rows: number }, []>(
          "SELECT SUM(amount_cents) AS total, COUNT(*) AS rows FROM transactions",
        )
        .get(),
    ).toEqual(sumBefore);
    expect(
      sqlite
        .query(
          "SELECT id, type, account_id, counterparty_account_id, expected_cents, due_day FROM recurring_templates ORDER BY id",
        )
        .all(),
    ).toEqual(templatesBefore);
    expect(sqlite.query("PRAGMA foreign_key_check").all()).toEqual([]);
  });

  test("is idempotent when its statements run again", () => {
    const { sqlite, partialDir } = openWithMigrationsBefore(NEW_MIGRATION);
    seedLegacyRows(sqlite);
    fs.copyFileSync(path.join(MIGRATIONS_DIR, NEW_MIGRATION), path.join(partialDir, NEW_MIGRATION));
    runSqlMigrations(sqlite, partialDir);
    const linksAfterFirst = links(sqlite);
    const subscriptionsAfterFirst = sqlite.query("SELECT * FROM subscriptions").all();

    sqlite.run(fs.readFileSync(path.join(MIGRATIONS_DIR, NEW_MIGRATION), "utf8"));

    expect(links(sqlite)).toEqual(linksAfterFirst);
    expect(sqlite.query("SELECT * FROM subscriptions").all()).toEqual(subscriptionsAfterFirst);
    expect(sqlite.query("SELECT COUNT(*) AS n FROM obligation_types").get()).toEqual({ n: 4 });
  });

  test("creates no subscription when Smart Fit does not exist", () => {
    const { sqlite, partialDir } = openWithMigrationsBefore(NEW_MIGRATION);
    seedLegacyRows(sqlite, { withSmartFit: false });
    fs.copyFileSync(path.join(MIGRATIONS_DIR, NEW_MIGRATION), path.join(partialDir, NEW_MIGRATION));
    runSqlMigrations(sqlite, partialDir);
    expect(sqlite.query("SELECT * FROM subscriptions").all()).toEqual([]);
    expect(
      sqlite
        .query(
          "SELECT obligation_type_id AS type FROM recurring_templates WHERE id = 'tpl-savings'",
        )
        .get(),
    ).toEqual({ type: "type-accounts" });
  });
});
