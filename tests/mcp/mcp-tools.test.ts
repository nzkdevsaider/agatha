import { afterEach, describe, expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { NO_BANK_FILTER } from "../../src/core/schemas";
import { createAgathaMcpServer } from "../../src/mcp/server";
import { AuditService } from "../../src/services/audit-service";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

let env: TestEnv | undefined;

afterEach(() => {
  env?.cleanup();
  env = undefined;
});

async function connect() {
  env = createTestEnv();
  const audit = new AuditService(env.handle, env.ledgerService);
  const server = createAgathaMcpServer({
    queryService: env.queryService,
    proposalService: env.proposalService,
    catalogService: env.catalogService,
    settingsService: env.settingsService,
    notificationService: env.notificationService,
    ledgerService: env.ledgerService,
    categoryService: env.categoryService,
    bankService: env.bankService,
    auditService: audit,
    redactPii: true,
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { client, audit };
}

const textOf = (result: Awaited<ReturnType<Client["callTool"]>>) =>
  (result.content as Array<{ type: string; text: string }>)[0]?.text ?? "";

describe("MCP tools", () => {
  test("a successful tool call is audited as the MCP client", async () => {
    const { client, audit } = await connect();
    const result = await client.callTool({
      name: "get_cycle_summary",
      arguments: { today: "2026-12-16" },
    });
    expect(result.isError).toBeFalsy();
    expect(audit.query({ actorPrefix: "ai:mcp" }).items[0]).toMatchObject({
      action: "mcp_tool:get_cycle_summary",
      outcome: "ok",
    });
  });

  test("a domain error comes back as isError with its code and is audited", async () => {
    const { client, audit } = await connect();
    const result = await client.callTool({
      name: "propose_mutation",
      arguments: {
        idempotencyKey: "mcp-bad-transfer",
        summary: "Move money",
        payload: {
          action: "create_transaction",
          data: {
            accountId: "acc-checking",
            type: "Transfer",
            amountCents: 1000,
            category: "Transfer",
            description: "Move money",
            occurredOn: "2026-12-16",
          },
        },
      },
    });
    expect(result.isError).toBe(true);
    expect(JSON.parse(textOf(result))).toMatchObject({ error: "TRANSFER_COUNTERPARTY_REQUIRED" });
    expect(audit.query({ actorPrefix: "ai:mcp" }).items[0]).toMatchObject({
      action: "mcp_tool:propose_mutation",
      outcome: "error",
      errorCode: "TRANSFER_COUNTERPARTY_REQUIRED",
    });
  });

  test("get_projection accepts today", async () => {
    const { client } = await connect();
    const result = await client.callTool({
      name: "get_projection",
      arguments: { today: "2027-03-02", cyclesCount: 1 },
    });
    expect(JSON.parse(textOf(result)).data.rows[0].payCycleId).toBe("2027-02-Q30");
  });

  test("check_spending reports free cash and daily allowance after a purchase", async () => {
    const { client } = await connect();
    const result = await client.callTool({
      name: "check_spending",
      arguments: { amountCents: 13000, today: "2026-12-16" },
    });
    const { data } = JSON.parse(textOf(result));
    expect(data.payCycleId).toBe("2026-12-Q15");
    expect(data.freeCashAfterCents).toBe(data.freeCashBeforeCents - 13000);
    expect(data.dailyAllowanceAfterCents).toBe(
      Math.round(data.freeCashAfterCents / data.remainingDays),
    );
    expect(data.nextCycles.map((row: { payCycleId: string }) => row.payCycleId)).toEqual([
      "2026-12-Q30",
      "2027-01-Q15",
    ]);
    expect(data.coveredBySavings).toEqual([]);
  });

  test("lists every read tool next to propose_mutation", async () => {
    const { client } = await connect();
    const names = (await client.listTools()).tools.map((tool) => tool.name).sort();
    expect(names).toEqual([
      "check_spending",
      "create_category",
      "describe_dashboard",
      "get_cycle_summary",
      "get_leak_report",
      "get_projection",
      "list_accounts",
      "list_audit_events",
      "list_banks",
      "list_cards",
      "list_categories",
      "list_notifications",
      "list_obligation_history",
      "list_obligations",
      "list_proposals",
      "list_rules",
      "list_settings",
      "list_subscriptions",
      "list_templates",
      "propose_account_changes",
      "propose_category_changes",
      "propose_mutation",
      "query_transactions",
      "reset_dashboard_layout",
      "set_dashboard_layout",
      "set_transaction_category",
      "undo_dashboard_layout",
    ]);
  });

  test("every read tool answers within the AI budget", async () => {
    const { client } = await connect();
    for (const name of [
      "get_cycle_summary",
      "get_projection",
      "get_leak_report",
      "query_transactions",
      "list_accounts",
      "list_obligations",
      "list_obligation_history",
      "list_templates",
      "list_rules",
      "list_proposals",
      "list_cards",
      "list_subscriptions",
      "list_audit_events",
      "list_banks",
      "list_notifications",
      "list_settings",
      "list_categories",
    ]) {
      const result = await client.callTool({ name, arguments: { today: "2026-12-16" } });
      expect({ name, isError: result.isError ?? false }).toEqual({ name, isError: false });
      expect(JSON.parse(textOf(result)).estimatedTokens).toBeLessThanOrEqual(4000);
    }
  });

  test("list_accounts redacts bank and account number", async () => {
    const { client } = await connect();
    const result = await client.callTool({ name: "list_accounts", arguments: {} });
    const checking = JSON.parse(textOf(result)).data.accounts.find(
      (account: { id: string }) => account.id === "acc-checking",
    );
    expect(checking).toMatchObject({
      bank: "[REDACTED]",
      accountNumber: "****",
      name: expect.any(String),
    });
  });

  test("list_cards returns the seeded credit card with bank and last4 redacted", async () => {
    const { client } = await connect();
    const result = await client.callTool({ name: "list_cards", arguments: {} });
    const card = JSON.parse(textOf(result)).data.cards.find(
      (item: { id: string }) => item.id === "card-acc-credit",
    );
    expect(card).toMatchObject({
      kind: "credit",
      accountId: "acc-credit",
      bank: "[REDACTED]",
      last4: "****",
      credit: { dueDay: 15, closingDay: 17 },
    });
  });

  test("list_obligations returns the cycle obligations and the tentative movements", async () => {
    const { client } = await connect();
    const result = await client.callTool({
      name: "list_obligations",
      arguments: { today: "2026-12-20", payCycleId: "2026-12-Q15" },
    });
    const data = JSON.parse(textOf(result)).data;
    expect(data.payCycleId).toBe("2026-12-Q15");
    expect(
      data.obligations.some((o: { templateId: string }) => o.templateId === "tpl-smartfit"),
    ).toBe(true);
    expect(Array.isArray(data.tentativeMovements)).toBe(true);
  });

  test("list_proposals shows whether a staged proposal was approved", async () => {
    const { client } = await connect();
    const staged = await client.callTool({
      name: "propose_mutation",
      arguments: {
        idempotencyKey: "mcp-coffee",
        summary: "Coffee",
        payload: {
          action: "create_transaction",
          data: {
            accountId: "acc-checking",
            type: "RealExpense",
            amountCents: 350,
            category: "Food",
            description: "Coffee",
            occurredOn: "2026-12-16",
          },
        },
      },
    });
    const proposalId = JSON.parse(textOf(staged)).data.proposal.id;
    env?.proposalService.approveProposal(proposalId, {});
    const listed = await client.callTool({ name: "list_proposals", arguments: {} });
    expect(JSON.parse(textOf(listed)).data.proposals[0]).toMatchObject({
      id: proposalId,
      status: "approved",
      summary: "Coffee",
    });
  });

  test("set_transaction_category assigns the category and creates it when missing", async () => {
    const { client, audit } = await connect();
    const service = env?.categoryService;
    const committed = env?.ledgerService.commitTransaction({
      accountId: "acc-checking",
      type: "RealExpense",
      amountCents: 1200,
      category: "Discretionary",
      description: "Vet visit",
      occurredOn: "2026-12-16",
    });
    const result = await client.callTool({
      name: "set_transaction_category",
      arguments: { transactionId: committed?.transactionId, category: "Pet care" },
    });
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(textOf(result)).data).toMatchObject({
      transactionId: committed?.transactionId,
      category: "Pet care",
      categoryCreated: true,
    });
    expect(service?.list().map((category) => category.name)).toContain("Pet care");
    expect(audit.query({ actionPrefix: "transaction:set_category" }).items[0]).toMatchObject({
      actor: "ai:agent",
      entityId: committed?.transactionId,
    });
  });

  test("create_category returns the existing category when the name is taken", async () => {
    const { client } = await connect();
    const created = await client.callTool({ name: "create_category", arguments: { name: "pets" } });
    const again = await client.callTool({ name: "create_category", arguments: { name: "PETS" } });
    const first = JSON.parse(textOf(created)).data;
    const second = JSON.parse(textOf(again)).data;
    expect(first).toMatchObject({ name: "pets", created: true });
    expect(second).toMatchObject({ id: first.id, name: "pets", created: false });
  });

  test("list_categories returns the catalog with usage counts", async () => {
    const { client } = await connect();
    const result = await client.callTool({ name: "list_categories", arguments: {} });
    const categories = JSON.parse(textOf(result)).data.categories as Array<{
      name: string;
      usageCount: number;
    }>;
    expect(categories.map((category) => category.name)).toContain("Household");
  });

  test("query_transactions filters by bank and by the no-bank option", async () => {
    const { client } = await connect();
    env?.ledgerService.commitTransaction({
      accountId: "acc-checking",
      type: "RealExpense",
      amountCents: 700,
      category: "Discretionary",
      description: "Debit lunch",
      occurredOn: "2026-12-16",
    });
    const named = await client.callTool({
      name: "query_transactions",
      arguments: { bank: "panama bank" },
    });
    expect(named.isError).toBeFalsy();
    expect(JSON.parse(textOf(named)).data.items).toHaveLength(1);
    const none = await client.callTool({
      name: "query_transactions",
      arguments: { bank: NO_BANK_FILTER },
    });
    expect(none.isError).toBeFalsy();
    expect(JSON.parse(textOf(none)).data.items).toHaveLength(0);
  });
});
