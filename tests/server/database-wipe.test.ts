import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { seedAgathaDb } from "../../src/db/seed";
import { wipeDatabase } from "../../src/services/database-wipe";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

describe("database wipe", () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  afterEach(() => {
    env.cleanup();
  });

  const wipe = (body: object = { confirm: "DELETE" }, headers: Record<string, string> = {}) =>
    createTestApp(env).request("/api/database/wipe", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  const count = (table: string) =>
    (env.handle.sqlite.query(`SELECT count(*) n FROM ${table}`).get() as { n: number }).n;
  const spend = () =>
    env.ledgerService.commitTransaction({
      accountId: "acc-checking",
      type: "RealExpense",
      amountCents: 900,
      category: "Food",
      description: "Lunch",
      occurredOn: "2026-12-20",
    });

  test("refuses without the confirmation or from another origin", async () => {
    spend();
    expect((await wipe({})).status).toBe(400);
    expect((await wipe({ confirm: "yes" })).status).toBe(400);
    expect((await wipe(undefined, { Origin: "https://evil.example" })).status).toBe(403);
    expect(count("transactions")).toBe(1);
  });

  test("empties every table, receipts and Agatha backups, and nothing else", async () => {
    spend();
    env.settingsService.set("general.locale", "en");
    const receipts = path.join(env.dataDir, "receipts");
    fs.mkdirSync(receipts, { recursive: true });
    fs.writeFileSync(path.join(receipts, "a.webp"), "x");
    for (const dir of [
      "snapshot-2026-12-22T04-43-52-771Z",
      "history/snapshot-2026-12-22T04-43-52-771Z",
      "history-initial/snapshot-2026-12-22T04-43-52-771Z",
      "snapshot-holiday-photos",
      "mine",
    ]) {
      fs.mkdirSync(path.join(env.backupDir, dir), { recursive: true });
    }
    const revision = env.ledgerService.getLedgerRevision();

    expect((await wipe()).status).toBe(200);

    for (const table of [
      "transactions",
      "ledger_commits",
      "accounts",
      "categories",
      "banks",
      "audit_events",
      "cycle_obligations",
      "recurring_templates",
    ]) {
      expect([table, count(table)]).toEqual([table, 0]);
    }
    expect(env.settingsService.get<string>("general.locale")).toBe("es");
    expect(count("obligation_types")).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(receipts, "a.webp"))).toBe(false);
    expect(fs.readdirSync(env.backupDir).sort()).toEqual(["mine", "snapshot-holiday-photos"]);
    expect(env.ledgerService.getLedgerRevision()).toBeGreaterThan(revision);
  });

  test("a restart does not seed again and the forecast expects no income", async () => {
    await wipe();
    seedAgathaDb(env.handle);
    expect(count("accounts")).toBe(0);
    expect(count("recurring_templates")).toBe(0);
    const [first] = env.queryService.getProjection({ today: "2026-12-20" }).rows;
    expect(JSON.stringify(first)).not.toContain("53400");
  });

  test("the first account of each type drives the dashboard again", async () => {
    await wipe();
    const account = env.catalogService.createAccount({
      name: "Mine",
      type: "Checking",
      openingBalanceCents: 10000,
    });
    expect(account.id).toBe("acc-checking");
    expect(
      env.catalogService.createAccount({ name: "Other", type: "Checking", openingBalanceCents: 0 })
        .id,
    ).not.toBe("acc-checking");
    spend();
    const summary = env.queryService.getCycleSummary({ today: "2026-12-20" });
    expect(summary.summary.freeCashCents as number).toBe(9100);
  });

  test("only this computer's app can ask for it", async () => {
    spend();
    const plain = await wipe(undefined, { "Content-Type": "text/plain" });
    expect(plain.status).toBe(400);
    const token = "token-for-the-phone";
    const remote = await createTestApp(env, { captureToken: token }).request("/api/database/wipe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "X-Forwarded-For": "100.64.0.1",
      },
      body: JSON.stringify({ confirm: "DELETE" }),
    });
    expect(remote.status).toBe(403);
    expect(count("transactions")).toBe(1);
  });

  test("a failed file delete leaves the database untouched", () => {
    spend();
    const notAFolder = path.join(env.tempDir, "file");
    fs.writeFileSync(notAFolder, "x");
    expect(() =>
      wipeDatabase({ handle: env.handle, dataDir: env.dataDir, backupDir: notAFolder }),
    ).toThrow();
    expect(count("transactions")).toBe(1);
  });

  test("does not report success while another reader keeps the old data", async () => {
    spend();
    const reader = new Database(path.join(env.dataDir, "agatha.db"));
    reader.run("BEGIN");
    reader.query("SELECT * FROM transactions").all();
    const response = await wipe();
    reader.run("COMMIT");
    reader.close();
    expect(response.status).toBe(409);
  }, 30_000);

  test("a template in the emptied app asks for an account first", async () => {
    await wipe();
    expect(() =>
      env.catalogService.createTemplate({
        name: "Rent",
        expectedCents: 1000,
        dueDay: 20,
        assignedCycle: "Q15",
        type: "RealExpense",
        category: "Home",
      } as never),
    ).toThrow("account");
  });

  test("refuses another local app and accepts the app's own origin", async () => {
    spend();
    const other = await wipe(undefined, {
      Host: "localhost:5173",
      Origin: "http://localhost:9999",
    });
    expect(other.status).toBe(403);
    expect(count("transactions")).toBe(1);
    const own = await wipe(undefined, { Host: "localhost:5173", Origin: "http://localhost:5173" });
    expect(own.status).toBe(200);
  });
});
