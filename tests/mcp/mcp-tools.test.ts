import { afterEach, describe, expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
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
});
