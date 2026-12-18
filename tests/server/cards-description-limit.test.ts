import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runSqlMigrations } from "../../src/db/client";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

let env: TestEnv | undefined;
let tempDir: string | null = null;

afterEach(() => {
  env?.cleanup();
  env = undefined;
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  tempDir = null;
});

const post = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

interface CardView {
  id: string;
  label: string;
  description: string;
  bank: string;
  accountName: string;
  isExpired: boolean;
  credit: { limitCents: number | null; debtCents: number; overLimit: boolean } | null;
}

describe("cards without a name", () => {
  test("a credit card needs only bank and last4, takes an optional description and a limit", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const res = await app.request(
      "/api/cards",
      post({ kind: "credit", bank: "Banco General", last4: "1234", creditLimitCents: 100000 }),
    );
    expect(res.status).toBe(201);
    const card = ((await res.json()) as { item: CardView }).item;
    expect(card).toMatchObject({
      label: "Banco General •••• 1234",
      description: "",
      accountName: "Banco General •••• 1234",
      credit: { limitCents: 100000, debtCents: 0, overLimit: false },
    });
  });

  test("the dashboard shows what is available on a credit card: its limit minus its debt", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const created = await app.request(
      "/api/cards",
      post({
        kind: "credit",
        bank: "Banistmo",
        last4: "4242",
        creditLimitCents: 100000,
        openingDebtCents: 85662,
      }),
    );
    const card = ((await created.json()) as { item: CardView & { accountId: string } }).item;

    const { accounts } = (await (
      await app.request("/api/dashboard?today=2026-12-16")
    ).json()) as { accounts: Array<{ id: string; balanceCents: number; creditLimitCents: number }> };
    const account = accounts.find((item) => item.id === card.accountId);
    expect(account).toMatchObject({ balanceCents: -85662, creditLimitCents: 100000 });
    const { evaluateDataset } = await import("../../src/core/dashboard");
    const row = evaluateDataset("accounts", {
      accounts: [{ name: "Banistmo", type: "CreditCard", ...account }],
    } as never).rows[0];
    expect(row).toMatchObject({ limit: 1000, available: 143.38 });
  });

  test("the bank is required", async () => {
    env = createTestEnv();
    const res = await createTestApp(env).request(
      "/api/cards",
      post({ kind: "debit", last4: "9876", accountId: "acc-checking" }),
    );
    expect(res.status).toBe(400);
  });

  test("a debt above the limit is flagged and an old expiry is expired", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const created = (
      (await (
        await app.request(
          "/api/cards",
          post({
            kind: "credit",
            bank: "Banistmo",
            last4: "4242",
            description: "Viajes",
            creditLimitCents: 50000,
            openingDebtCents: 60000,
            expiryMonth: 1,
            expiryYear: 2020,
          }),
        )
      ).json()) as { item: CardView }
    ).item;
    expect(created).toMatchObject({
      description: "Viajes",
      isExpired: true,
      credit: { limitCents: 50000, debtCents: 60000, overLimit: true },
    });

    const fresh = (
      (await (
        await app.request(
          "/api/cards",
          post({
            kind: "debit",
            bank: "BAC",
            last4: "1111",
            accountId: "acc-checking",
            expiryYear: 2099,
            expiryMonth: 12,
          }),
        )
      ).json()) as { item: CardView }
    ).item;
    expect(fresh.isExpired).toBe(false);
  });
});

describe("migration 0006", () => {
  test("keeps the old card name as its description and adds an empty limit", () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agatha-migration-"));
    const dir = path.join(tempDir, "drizzle");
    fs.mkdirSync(dir);
    const source = path.resolve(process.cwd(), "drizzle");
    for (const file of fs.readdirSync(source).filter((name) => name.endsWith(".sql"))) {
      if (file < "0006") fs.copyFileSync(path.join(source, file), path.join(dir, file));
    }
    const sqlite = new Database(":memory:");
    sqlite.run("PRAGMA foreign_keys = ON");
    runSqlMigrations(sqlite, dir);
    sqlite.run(`
      INSERT INTO accounts (id, name, type, opening_balance_cents, bank, last4, created_at)
        VALUES ('acc-credit', 'Credit Card', 'CreditCard', 0, 'Panama Bank', '0000', '2026-01-01');
      INSERT INTO cards (id, kind, name, bank, last4, account_id, created_at)
        VALUES ('card-acc-credit', 'credit', 'Credit Card', 'Panama Bank', '0000', 'acc-credit', '2026-01-01');
    `);
    for (const file of fs.readdirSync(source).filter((name) => name.startsWith("0006"))) {
      fs.copyFileSync(path.join(source, file), path.join(dir, file));
    }
    runSqlMigrations(sqlite, dir);
    expect(
      sqlite.query("SELECT description, credit_limit_cents AS limitCents FROM cards").get(),
    ).toEqual({ description: "Credit Card", limitCents: null });
    sqlite.close();
  });
});
