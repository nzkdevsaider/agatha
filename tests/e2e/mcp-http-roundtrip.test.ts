import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createAgathaMcpServer } from "../../src/mcp/server";
import { createAgathaApp } from "../../src/server/routes";
import { AuditService } from "../../src/services/audit-service";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

const TEST_TOKEN = "agatha-e2e-token-987654";

describe("E2E round-trip: HTTP capture + obligation pay + proposal approval + MCP server", () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  afterEach(() => {
    env.cleanup();
  });

  test("full cycle flow from Dec 15 deposit through bill payment, proposal approval, and reconciliation", async () => {
    const app = createAgathaApp({
      handle: env.handle,
      ledgerService: env.ledgerService,
      queryService: env.queryService,
      proposalService: env.proposalService,
      receiptStore: env.receiptStore,
      dataDir: env.dataDir,
      backupDir: env.backupDir,
      captureToken: TEST_TOKEN,
      redactAiPii: true,
    });

    // Ensure MCP server instantiates cleanly with shared services
    const mcp = createAgathaMcpServer({
      queryService: env.queryService,
      proposalService: env.proposalService,
      catalogService: env.catalogService,
      settingsService: env.settingsService,
      notificationService: env.notificationService,
      ledgerService: env.ledgerService,
      categoryService: env.categoryService,
      bankService: env.bankService,
      auditService: new AuditService(env.handle, env.ledgerService),
      redactPii: true,
    });
    expect(mcp).toBeDefined();

    // 1. Deposit Dec 15 consolidated payroll ($1,428.00)
    const depRes = await app.request("http://127.0.0.1:3001/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountId: "acc-checking",
        type: "Income",
        amountCents: 142800,
        category: "Payroll",
        description: "Dec 15 Vacation + Decimo",
        occurredOn: "2026-12-15",
      }),
    });
    expect(depRes.status).toBe(201);

    // 2. Load dashboard and verify $534.00 quarantine + $360.00 Decimo surplus
    const dash = (await (
      await app.request("http://127.0.0.1:3001/api/dashboard?today=2026-12-15")
    ).json()) as {
      carryover: { quarantinedReserveCents: number; surplusCents: number };
      obligations: Array<{ id: string; templateId: string }>;
    };
    expect(dash.carryover.quarantinedReserveCents).toBe(53400);
    expect(dash.carryover.surplusCents).toBe(36000);

    // 3. Pay Electricity obligation at $9.10 (+$1.60 over baseline)
    const elec = dash.obligations.find((o) => o.templateId === "tpl-electricity");
    expect(elec).toBeDefined();
    const payRes = await app.request(`http://127.0.0.1:3001/api/obligations/${elec?.id}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actualCents: 910,
        paidOn: "2026-12-15",
        accountId: "acc-checking",
      }),
    });
    expect(payRes.status).toBe(200);

    // 4. Stage mobile capture and approve it
    const capRes = await app.request("http://127.0.0.1:3001/api/capture", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${TEST_TOKEN}`,
      },
      body: JSON.stringify({
        idempotencyKey: "e2e-cap-1",
        amountCents: 1200,
        category: "Discretionary",
        description: "Lunch",
        occurredOn: "2026-12-15",
      }),
    });
    expect(capRes.status).toBe(201);
    const capJson = (await capRes.json()) as { proposal: { id: string } };

    const approveRes = await app.request(
      `http://127.0.0.1:3001/api/proposals/${capJson.proposal.id}/approve`,
      { method: "POST" },
    );
    expect(approveRes.status).toBe(200);

    // 5. Verify AI read endpoint returns bounded payload & detects BILL_CREEP + MISSING_RECEIPT
    const aiRes = await app.request(
      "http://127.0.0.1:3001/api/ai/read/cycle-summary?today=2026-12-15",
    );
    expect(aiRes.status).toBe(200);
    const aiJson = (await aiRes.json()) as {
      truncated: boolean;
      estimatedTokens: number;
      data: { leaks: Array<{ code: string }> };
    };
    expect(aiJson.truncated).toBe(false);
    expect(aiJson.estimatedTokens).toBeLessThanOrEqual(4000);
    const leakCodes = aiJson.data.leaks.map((l) => l.code);
    expect(leakCodes).toContain("BILL_CREEP");
    expect(leakCodes).toContain("MISSING_RECEIPT");

    // 6. Verify SQLite integrity check passes after all mutations
    const health = (await (await app.request("http://127.0.0.1:3001/api/health")).json()) as {
      ok: boolean;
      sqliteIntegrity: string;
    };
    expect(health.ok).toBe(true);
    expect(health.sqliteIntegrity).toBe("ok");
  });
});
