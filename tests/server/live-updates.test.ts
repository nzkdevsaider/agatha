import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { openAgathaDb } from "../../src/db/client";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

const SETTLE_MS = 700;

describe("GET /api/events", () => {
  let env: TestEnv;
  let app: ReturnType<typeof createTestApp>;
  let cancel: () => Promise<void>;
  let received: string;

  const changes = () => received.split("event: change").length - 1;
  const settle = () => Bun.sleep(SETTLE_MS);

  beforeEach(async () => {
    env = createTestEnv();
    app = createTestApp(env);
    received = "";
    const response = await app.request("/api/events");
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    const pump = (async () => {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        received += decoder.decode(value);
      }
    })();
    cancel = async () => {
      await reader.cancel();
      await pump;
    };
    await settle();
  });

  afterEach(async () => {
    await cancel();
    env.cleanup();
  });

  const createBank = (name: string) =>
    app.request("/api/banks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });

  test("announces a write made through the API once", async () => {
    expect((await createBank("Northwind")).status).toBe(201);
    await settle();
    expect(changes()).toBe(1);
  });

  test("announces a write made by another connection, as the MCP server does", async () => {
    const other = openAgathaDb({ dbPath: env.handle.dbPath });
    other.sqlite.run("UPDATE accounts SET name = name || '!'");
    other.close();
    await settle();
    expect(changes()).toBe(1);
  });

  test("stays quiet while the app only reads", async () => {
    const reads = [
      "dashboard",
      "dashboard/layout/history",
      "accounts",
      "banks",
      "categories",
      "cards",
      "subscriptions",
      "templates",
      "obligation-types",
      "obligations/history",
      "transactions",
      "proposals",
      "settings",
      "ai/config",
      "audit",
      "ledger/commits",
      "notifications",
    ];
    for (const path of reads) expect((await app.request(`/api/${path}`)).status).toBe(200);
    await settle();
    received = "";
    for (const path of reads) await app.request(`/api/${path}`);
    await settle();
    expect(changes()).toBe(0);
  });

  test("audits a failed read without announcing it", async () => {
    expect((await app.request("/api/transactions/missing")).status).toBe(404);
    await settle();
    expect(env.auditService.query({ outcome: "error" }).items).toHaveLength(1);
    expect(changes()).toBe(0);
    await createBank("Northwind");
    await settle();
    expect(changes()).toBe(1);
  });

  test("requires the token from a tunnel", async () => {
    const response = await app.request("/api/events", {
      headers: { "CF-Connecting-IP": "203.0.113.9" },
    });
    expect(response.status).toBe(403);
  });

  test("does not block the database wipe", async () => {
    const response = await app.request("/api/database/wipe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: "DELETE" }),
    });
    expect(response.status).toBe(200);
    await settle();
    expect(changes()).toBe(1);
  });
});
