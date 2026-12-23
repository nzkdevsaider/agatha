import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { redactPii } from "../../src/core/ai-payload";
import { createAgathaApp } from "../../src/server/routes";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

describe("account number", () => {
  let env: TestEnv;
  beforeEach(() => {
    env = createTestEnv();
  });
  afterEach(() => env.cleanup());

  const send = async (method: string, path: string, body: unknown) => {
    const app = createAgathaApp({
      handle: env.handle,
      ledgerService: env.ledgerService,
      queryService: env.queryService,
      proposalService: env.proposalService,
      receiptStore: env.receiptStore,
      dataDir: env.dataDir,
      backupDir: env.backupDir,
    });
    const response = await app.request(`http://127.0.0.1:3001${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };

  const account = { name: "Ahorro", type: "Savings", openingBalanceCents: 0 };

  test("is optional", async () => {
    const created = await send("POST", "/api/accounts", account);
    expect(created.status).toBe(201);
    expect(created.body.accountNumber).toBeNull();
  });

  test("is stored whole, kept by unrelated edits and clearable", async () => {
    const created = await send("POST", "/api/accounts", {
      ...account,
      accountNumber: "04-57-98-959993-0",
    });
    expect(created.body.accountNumber).toBe("04-57-98-959993-0");
    const path = `/api/accounts/${created.body.id}`;
    expect((await send("PATCH", path, { name: "Fondo" })).body.accountNumber).toBe(
      "04-57-98-959993-0",
    );
    expect((await send("PATCH", path, { accountNumber: null })).body.accountNumber).toBeNull();
  });

  const fullCard = "4111111111112222";
  const card = { ...account, type: "CreditCard" };
  const propose = (data: Record<string, unknown>) =>
    env.proposalService.createProposal({
      idempotencyKey: "account-number",
      source: "ai",
      summary: "Accounts",
      payload: {
        action: "update_accounts",
        data: { createBanks: [], bankRenames: [], createAccounts: [], accountUpdates: [], ...data },
      },
    });

  test("never accepts a full number on a credit card account", async () => {
    const created = await send("POST", "/api/accounts", { ...card, accountNumber: fullCard });
    expect(created.status).toBe(400);
    const short = await send("PATCH", "/api/accounts/acc-credit", { accountNumber: "12" });
    expect(short.status).toBe(400);
    expect(() => propose({ createAccounts: [{ ...card, accountNumber: fullCard }] })).toThrow();
    expect(() =>
      propose({ accountUpdates: [{ accountId: "acc-credit", accountNumber: fullCard }] }),
    ).toThrow();
  });

  test("masks numbers in the audit log and in proposal descriptions", () => {
    env.auditService.record({
      actor: "mcp:test",
      action: "tool:propose_account_changes",
      outcome: "error",
      details: { args: { createAccounts: [{ accountNumber: fullCard }] } },
    });
    expect(
      JSON.stringify(env.handle.sqlite.query("SELECT details_json FROM audit_events").all()),
    ).not.toContain(fullCard);
    const { proposal } = propose({
      accountUpdates: [{ accountId: "acc-checking", accountNumber: "03-01-556677-9999" }],
    });
    const changes = JSON.stringify(env.proposalService.describeChanges(proposal.id));
    expect(changes).toContain("•••• 9999");
    expect(changes).not.toContain("556677");
  });

  test("rejects characters that are not part of an account number", async () => {
    const created = await send("POST", "/api/accounts", { ...account, accountNumber: "<b>1" });
    expect(created.status).toBe(400);
  });

  test("is masked in payloads for cloud AI", () => {
    expect(redactPii({ accountNumber: "04-57-98-959993-0" })).toEqual({ accountNumber: "****" });
  });
});
