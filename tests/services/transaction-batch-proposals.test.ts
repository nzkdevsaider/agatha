import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { AiChatService } from "../../src/services/ai-chat-service";
import { AuditService } from "../../src/services/audit-service";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

const expenses = [
  { description: "Dorado Center", amountCents: 1074 },
  { description: "Farmacias Arrocha", amountCents: 4083 },
  { description: "La Onda", amountCents: 641 },
  { description: "Cinepolis", amountCents: 1465 },
];

function chatReply(message: Record<string, unknown>) {
  return new Response(JSON.stringify({ choices: [{ message }] }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("several movements staged as one proposal", () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  afterEach(() => {
    env.cleanup();
  });

  test("approving a create_transactions proposal commits every movement at once", () => {
    const before = Number(env.ledgerService.getAccountBalances()["acc-checking"] ?? 0);
    const transactionCount = env.queryService.queryTransactions({ limit: 500, offset: 0 }).total;

    const { proposal } = env.proposalService.createProposal({
      idempotencyKey: "batch-proposal-1",
      source: "ai",
      summary: "Gastos de hoy",
      payload: {
        action: "create_transactions",
        data: {
          transactions: expenses.map(({ description, amountCents }) => ({
            accountId: "acc-checking",
            type: "RealExpense",
            amountCents,
            category: "General",
            description,
            occurredOn: "2026-12-17",
          })),
        },
      },
    });

    expect(env.proposalService.describeChanges(proposal.id)).toHaveLength(1);

    const approved = env.proposalService.approveProposal(proposal.id);

    expect(approved.committedTransactionId).toBeTruthy();
    expect(Number(env.ledgerService.getAccountBalances()["acc-checking"])).toBe(before - 7263);
    expect(env.queryService.queryTransactions({ limit: 500, offset: 0 }).total).toBe(
      transactionCount + 4,
    );
    expect(env.proposalService.listProposals("pending")).toHaveLength(0);
  });

  test("the chat stages several expenses passed to propose_mutation as one proposal", async () => {
    let callCount = 0;
    const mockFetch = (async () => {
      callCount++;
      if (callCount > 1) return chatReply({ role: "assistant", content: "Listo para aprobar." });
      return chatReply({
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: "tc-batch",
            type: "function",
            function: {
              name: "propose_mutation",
              arguments: JSON.stringify({
                summary: "Gastos de hoy ($72.63)",
                payload: {
                  action: "create_transactions",
                  data: {
                    transactions: expenses.map(({ description, amountCents }) => ({
                      type: "RealExpense",
                      amountDollars: amountCents / 100,
                      description,
                    })),
                  },
                },
              }),
            },
          },
        ],
      });
    }) as unknown as typeof fetch;

    const aiService = new AiChatService(
      { ...env, auditService: new AuditService(env.handle, env.ledgerService) },
      { baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:7b" },
      mockFetch,
    );

    const res = await aiService.chat({
      messages: [{ role: "user", content: "Registra estos gastos que tuve hoy" }],
      locale: "es",
    });

    expect(res.stagedProposalIds).toHaveLength(1);
    const [pending] = env.proposalService.listProposals("pending");
    expect(pending?.payload).toMatchObject({
      action: "create_transactions",
      data: {
        transactions: expenses.map(({ description, amountCents }) => ({
          accountId: "acc-checking",
          type: "RealExpense",
          amountCents,
          description,
        })),
      },
    });
  });
});
