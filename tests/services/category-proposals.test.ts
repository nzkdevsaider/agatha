import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { cents, formatMoney } from "../../src/core/money";
import { recurringTemplates, transactions } from "../../src/db/schema";
import { createAgathaApp } from "../../src/server/routes";
import { AiChatService } from "../../src/services/ai-chat-service";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

type ChatBody = { tools?: Array<{ function: { name: string } }>; tool_choice?: string };

function completion(message: Record<string, unknown>) {
  return new Response(
    JSON.stringify({ choices: [{ message: { role: "assistant", ...message } }] }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    },
  );
}

function toolCall(id: string, name: string, args: unknown) {
  return { id, type: "function", function: { name, arguments: JSON.stringify(args) } };
}

describe("category changes staged as proposals", () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  afterEach(() => {
    env.cleanup();
  });

  function seedExpense(category: string) {
    return env.ledgerService.commitTransaction(
      {
        accountId: "acc-checking",
        type: "RealExpense",
        amountCents: 1250,
        category,
        description: "Farmacia",
        occurredOn: "2026-12-10",
      },
      "test",
    ).transactionId;
  }

  test("renaming into an existing category merges it: movements and templates move and the old one is deleted", () => {
    const household = env.categoryService.list().find((category) => category.name === "Household");
    if (!household) throw new Error("seed has no Household category");
    env.categoryService.create("Hogar", "test");
    const transactionId = seedExpense("Household");

    const { proposal } = env.proposalService.createProposal({
      idempotencyKey: "cat-merge",
      source: "ai",
      summary: "Traducir",
      payload: {
        action: "update_categories",
        data: { renames: [{ categoryId: household.id, name: "Hogar" }], assignments: [] },
      },
    });

    expect(env.proposalService.describeChanges(proposal.id)).toEqual([
      { kind: "merge", subject: "", before: "Household", after: "Hogar" },
    ]);
    env.proposalService.approveProposal(proposal.id);

    const names = env.categoryService.list().map((category) => category.name);
    expect(names).toContain("Hogar");
    expect(names).not.toContain("Household");
    const moved = env.handle.db
      .select({ category: transactions.category })
      .from(transactions)
      .where(eq(transactions.id, transactionId))
      .get();
    expect(moved?.category).toBe("Hogar");
    const template = env.handle.db
      .select({ category: recurringTemplates.category })
      .from(recurringTemplates)
      .where(eq(recurringTemplates.id, "tpl-household-q15"))
      .get();
    expect(template?.category).toBe("Hogar");
  });

  test("approving an update_categories proposal renames and reassigns in one step", () => {
    const health = env.categoryService.create("Health", "test");
    const transactionId = seedExpense("Health");
    const otherId = seedExpense("Discretionary");

    const { proposal, preview } = env.proposalService.createProposal({
      idempotencyKey: "cat-proposal-1",
      source: "ai",
      summary: "Renombrar categorías al español",
      payload: {
        action: "update_categories",
        data: {
          renames: [{ categoryId: health.id, name: "Salud" }],
          assignments: [{ transactionId: otherId, category: "Farmacia" }],
        },
      },
    });

    expect(preview.deltaBalances).toEqual({});
    env.ledgerService.commitTransaction(
      {
        accountId: "acc-checking",
        type: "RealExpense",
        amountCents: 100,
        category: "Discretionary",
        description: "Otro",
        occurredOn: "2026-12-11",
      },
      "test",
    );

    const pending = env.proposalService.listProposals("pending").find((p) => p.id === proposal.id);
    expect(pending?.preview?.isStale).toBe(false);

    const result = env.proposalService.approveProposal(proposal.id);

    expect(result.committedTransactionId).toBeNull();
    const names = env.categoryService.list().map((category) => category.name);
    expect(names).toContain("Salud");
    expect(names).not.toContain("Health");
    expect(names).toContain("Farmacia");
    const byId = new Map(
      env.queryService
        .queryTransactions({ limit: 200, offset: 0 })
        .items.map((tx) => [tx.id, tx.category]),
    );
    expect(byId.get(transactionId)).toBe("Salud");
    expect(byId.get(otherId)).toBe("Farmacia");
    expect(env.proposalService.listProposals("approved").map((p) => p.id)).toContain(proposal.id);
  });

  test("describes each pending change as before and after", () => {
    const health = env.categoryService.create("Health", "test");
    const transactionId = seedExpense("Discretionary");
    const categories = env.proposalService.createProposal({
      idempotencyKey: "cat-proposal-diff",
      source: "ai",
      summary: "Renombrar y reasignar",
      payload: {
        action: "update_categories",
        data: {
          renames: [{ categoryId: health.id, name: "Salud" }],
          assignments: [{ transactionId, category: "Farmacia" }],
        },
      },
    });
    const movement = env.proposalService.createProposal({
      idempotencyKey: "mov-proposal-diff",
      source: "ai",
      summary: "Café",
      payload: {
        action: "create_transaction",
        data: {
          accountId: "acc-checking",
          type: "RealExpense",
          amountCents: 500,
          category: "Discretionary",
          description: "Café",
          occurredOn: "2026-12-15",
        },
      },
    });

    expect(env.proposalService.describeChanges(categories.proposal.id)).toEqual([
      { kind: "rename", subject: "", before: "Health", after: "Salud" },
      {
        kind: "assign",
        subject: "2026-12-10 · Farmacia ($12.50)",
        before: "Discretionary",
        after: "Farmacia",
      },
    ]);
    const balance = env.proposalService.describeChanges(movement.proposal.id);
    expect(balance).toHaveLength(1);
    expect(balance[0]?.kind).toBe("balance");
    const before = env.ledgerService.getAccountBalances()["acc-checking"] ?? 0;
    expect(balance[0]?.before).toBe(formatMoney(cents(before), "USD"));
    expect(balance[0]?.after).toBe(formatMoney(cents(before - 500), "USD"));

    env.proposalService.rejectProposal(movement.proposal.id);
    expect(env.proposalService.describeChanges(movement.proposal.id)).toEqual([]);
  });

  test("serves the pending changes over HTTP", async () => {
    const health = env.categoryService.create("Health", "test");
    const { proposal } = env.proposalService.createProposal({
      idempotencyKey: "cat-proposal-http",
      source: "ai",
      summary: "Renombrar",
      payload: {
        action: "update_categories",
        data: { renames: [{ categoryId: health.id, name: "Salud" }], assignments: [] },
      },
    });
    const app = createAgathaApp({ ...env });

    const res = await app.request(`/api/proposals/${proposal.id}/changes`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      items: [{ kind: "rename", subject: "", before: "Health", after: "Salud" }],
    });
    expect((await app.request("/api/proposals/prop-missing/changes")).status).toBe(404);
  });

  test("rejects a proposal that names an unknown category or transaction", () => {
    expect(() =>
      env.proposalService.createProposal({
        idempotencyKey: "cat-proposal-2",
        source: "ai",
        summary: "Bad rename",
        payload: {
          action: "update_categories",
          data: { renames: [{ categoryId: "cat-missing", name: "X" }], assignments: [] },
        },
      }),
    ).toThrow();
    expect(() =>
      env.proposalService.createProposal({
        idempotencyKey: "cat-proposal-3",
        source: "ai",
        summary: "Bad assignment",
        payload: {
          action: "update_categories",
          data: { renames: [], assignments: [{ transactionId: "tx-missing", category: "X" }] },
        },
      }),
    ).toThrow();
  });

  test("the chat stages category changes instead of writing them directly", async () => {
    const health = env.categoryService.create("Health", "test");
    const bodies: ChatBody[] = [];
    const mockFetch = (async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      if (bodies.length === 1) {
        return completion({
          content: null,
          tool_calls: [
            toolCall("call-1", "propose_category_changes", {
              summary: "Renombrar Health a Salud",
              renames: [{ categoryId: health.id, name: "Salud" }],
            }),
          ],
        });
      }
      return completion({ content: "Te dejé la propuesta para aprobar." });
    }) as typeof fetch;

    const ai = new AiChatService(
      env,
      { baseUrl: "http://127.0.0.1:11434/v1", model: "test" },
      mockFetch,
    );
    const res = await ai.chat({
      messages: [{ role: "user", content: "Pon las categorías en español" }],
      locale: "es",
    });

    const toolNames = bodies[0]?.tools?.map((tool) => tool.function.name) ?? [];
    expect(toolNames).toContain("propose_category_changes");
    expect(toolNames).not.toContain("create_category");
    expect(toolNames).not.toContain("set_transaction_category");
    expect(res.stagedProposals).toEqual([
      { id: res.stagedProposalIds[0] as string, summary: "Renombrar Health a Salud" },
    ]);
    expect(env.categoryService.list().map((category) => category.name)).toContain("Health");
  });

  test("an exhausted tool budget ends with a model summary, not a fixed message", async () => {
    const bodies: ChatBody[] = [];
    const mockFetch = (async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as ChatBody;
      bodies.push(body);
      if (body.tool_choice === "none") {
        return completion({ content: "Revisé tus categorías; falta proponer los cambios." });
      }
      return completion({
        content: null,
        tool_calls: [toolCall(`call-${bodies.length}`, "list_categories", {})],
      });
    }) as typeof fetch;

    const ai = new AiChatService(
      env,
      { baseUrl: "http://127.0.0.1:11434/v1", model: "test" },
      mockFetch,
    );
    const res = await ai.chat({
      messages: [{ role: "user", content: "Recategoriza todo" }],
      locale: "es",
    });

    expect(res.reply).toBe("Revisé tus categorías; falta proponer los cambios.");
    expect(bodies.at(-1)?.tool_choice).toBe("none");
  });

  test("an aborted chat stops calling the provider", async () => {
    const controller = new AbortController();
    let calls = 0;
    const mockFetch = (async (_url: string, _init?: RequestInit) => {
      calls++;
      controller.abort();
      return completion({
        content: null,
        tool_calls: [toolCall("call-1", "list_categories", {})],
      });
    }) as typeof fetch;

    const ai = new AiChatService(
      env,
      { baseUrl: "http://127.0.0.1:11434/v1", model: "test" },
      mockFetch,
    );

    await expect(
      ai.chat({ messages: [{ role: "user", content: "Hola" }], locale: "es" }, controller.signal),
    ).rejects.toThrow();
    expect(calls).toBe(1);
  });
});
