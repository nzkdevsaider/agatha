import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createModuleTools } from "../../src/modules/registry";
import { AiChatService } from "../../src/services/ai-chat-service";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

function completion(message: Record<string, unknown>, finishReason = "stop") {
  return new Response(
    JSON.stringify({
      choices: [{ message: { role: "assistant", ...message }, finish_reason: finishReason }],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

describe("AI chat token budget", () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  afterEach(() => {
    env.cleanup();
  });

  test("every completion request caps the reply length and turns off Ollama reasoning", async () => {
    const bodies: Array<{ max_tokens?: number; reasoning_effort?: string }> = [];
    const mockFetch = (async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return completion({ content: "Hola" });
    }) as typeof fetch;
    const ai = new AiChatService(env, { baseUrl: "http://x/v1", model: "test" }, mockFetch);

    await ai.chat({ messages: [{ role: "user", content: "Hola" }], locale: "es" });

    expect(bodies[0]?.max_tokens).toBe(4096);
    expect(bodies[0]?.reasoning_effort).toBe("none");
  });

  test("tool schemas use numeric exclusive bounds so Gemini accepts them", async () => {
    let tools = "";
    const mockFetch = (async (_url: string, init?: RequestInit) => {
      tools = JSON.stringify(JSON.parse(String(init?.body)).tools);
      return completion({ content: "Hola" });
    }) as typeof fetch;
    const ai = new AiChatService(env, { baseUrl: "http://x/v1", model: "test" }, mockFetch);

    await ai.chat({ messages: [{ role: "user", content: "Hola" }], locale: "es" });

    expect(tools).toContain('"exclusiveMinimum":0');
    expect(tools).not.toMatch(/"exclusive(Minimum|Maximum)":(true|false)/);
  });

  test("tool schemas describe unions with anyOf, which Gemini accepts, instead of oneOf", async () => {
    let tools = "";
    const mockFetch = (async (_url: string, init?: RequestInit) => {
      tools = JSON.stringify(JSON.parse(String(init?.body)).tools);
      return completion({ content: "Hola" });
    }) as typeof fetch;
    const ai = new AiChatService(env, { baseUrl: "http://x/v1", model: "test" }, mockFetch);

    await ai.chat({ messages: [{ role: "user", content: "Hola" }], locale: "es" });

    expect(tools).toContain('"anyOf"');
    expect(tools).not.toContain('"oneOf"');
  });

  test("the system prompt asks for brief replies that do not repeat staged changes", async () => {
    let systemPrompt = "";
    const mockFetch = (async (_url: string, init?: RequestInit) => {
      systemPrompt = JSON.parse(String(init?.body)).messages[0].content;
      return completion({ content: "Hola" });
    }) as typeof fetch;
    const ai = new AiChatService(env, { baseUrl: "http://x/v1", model: "test" }, mockFetch);

    await ai.chat({ messages: [{ role: "user", content: "Hola" }], locale: "es" });

    expect(systemPrompt).toContain(
      "REPLY STYLE (MANDATORY): answer in at most two short sentences.",
    );
  });

  test("the system prompt tells the model to redesign a card as a custom card under its id", async () => {
    let systemPrompt = "";
    const mockFetch = (async (_url: string, init?: RequestInit) => {
      systemPrompt = JSON.parse(String(init?.body)).messages[0].content;
      return completion({ content: "Hola" });
    }) as typeof fetch;
    const ai = new AiChatService(env, { baseUrl: "http://x/v1", model: "test" }, mockFetch);

    await ai.chat({ messages: [{ role: "user", content: "Hola" }], locale: "es" });

    expect(systemPrompt).toContain("replace it with a custom card that keeps its id");
  });

  test("a reply that claims success after a failed proposal tells the user nothing was staged", async () => {
    let calls = 0;
    const mockFetch = (async (_url: string, _init?: RequestInit) => {
      calls++;
      if (calls > 1) return completion({ content: "Listo, los cambios están para aprobar." });
      return completion({
        content: null,
        tool_calls: [
          {
            id: "call-1",
            type: "function",
            function: {
              name: "propose_category_changes",
              arguments: JSON.stringify({
                idempotencyKey: "clash",
                summary: "Traducir",
                renames: [{ categoryId: "cat-missing", name: "Comisiones Bancarias" }],
                assignments: [],
              }),
            },
          },
        ],
      });
    }) as typeof fetch;
    const ai = new AiChatService(env, { baseUrl: "http://x/v1", model: "test" }, mockFetch);

    const res = await ai.chat({ messages: [{ role: "user", content: "Traduce" }], locale: "es" });

    expect(res.stagedProposals).toHaveLength(0);
    expect(res.reply).toStartWith("No se preparó ningún cambio: Category cat-missing not found");
  });

  test("a reply that claims staged changes without calling a proposal tool is challenged once, then flagged", async () => {
    const bodies: Array<{ messages: Array<{ role: string; content: string | null }> }> = [];
    const mockFetch = (async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return completion({
        content: "Los cambios están listos para tu aprobación en la campana de notificaciones.",
      });
    }) as typeof fetch;
    const ai = new AiChatService(env, { baseUrl: "http://x/v1", model: "test" }, mockFetch);

    const res = await ai.chat({
      messages: [{ role: "user", content: "Elimina las categorias repetidas" }],
      locale: "es",
    });

    expect(bodies).toHaveLength(2);
    expect(bodies[1]?.messages.at(-1)?.content).toContain(
      "You said changes are ready for approval, but no proposal was staged in this turn.",
    );
    expect(res.reply).toStartWith("No se preparó ningún cambio.");
  });

  test("a challenged reply that then stages a proposal is kept as is", async () => {
    const bankFees = env.categoryService.create("BankFees", "test");
    let calls = 0;
    const mockFetch = (async (_url: string, _init?: RequestInit) => {
      calls++;
      if (calls === 1) return completion({ content: "Listo para tu aprobación." });
      if (calls === 2) {
        return completion({
          content: null,
          tool_calls: [
            {
              id: "call-1",
              type: "function",
              function: {
                name: "propose_category_changes",
                arguments: JSON.stringify({
                  summary: "Traducir",
                  renames: [{ categoryId: bankFees.id, name: "Comisiones" }],
                  assignments: [],
                }),
              },
            },
          ],
        });
      }
      return completion({ content: "Listo para tu aprobación." });
    }) as typeof fetch;
    const ai = new AiChatService(env, { baseUrl: "http://x/v1", model: "test" }, mockFetch);

    const res = await ai.chat({ messages: [{ role: "user", content: "Fusiona" }], locale: "es" });

    expect(calls).toBe(3);
    expect(res.stagedProposals).toHaveLength(1);
    expect(res.reply).toBe("Listo para tu aprobación.");
  });

  test("a reply cut by the length cap ends with an ellipsis", async () => {
    const mockFetch = (async (_url: string, _init?: RequestInit) =>
      completion({ content: "Una respuesta muy larga" }, "length")) as typeof fetch;
    const ai = new AiChatService(env, { baseUrl: "http://x/v1", model: "test" }, mockFetch);

    const res = await ai.chat({ messages: [{ role: "user", content: "Hola" }], locale: "es" });

    expect(res.reply).toBe("Una respuesta muy larga…");
  });

  test("a reply cut before writing any text explains the limit in the user's language", async () => {
    const mockFetch = (async (_url: string, _init?: RequestInit) =>
      completion({ content: "" }, "length")) as typeof fetch;
    const ai = new AiChatService(env, { baseUrl: "http://x/v1", model: "test" }, mockFetch);

    const res = await ai.chat({ messages: [{ role: "user", content: "Hola" }], locale: "es" });

    expect(res.reply).toBe(
      "La respuesta superó el límite de longitud antes de terminar. Pida menos cambios a la vez.",
    );
  });

  test("the dashboard catalog travels in describe_dashboard, not in every tool definition", () => {
    const tools = createModuleTools(env as never);
    const setLayout = tools.find((tool) => tool.name === "set_dashboard_layout");
    expect(setLayout?.description).not.toContain("projectedFree");
    const described = tools.find((tool) => tool.name === "describe_dashboard")?.execute({}) as {
      catalog: { metrics: string; datasets: string; sections: string[] };
    };
    expect(described.catalog.metrics).toContain("freeCash");
    expect(described.catalog.datasets).toContain("projectedFree = income − committed");
    expect(described.catalog.sections).toEqual(["balances", "leaks", "forecast"]);
  });

  test("get_cycle_summary sends only the obligation fields the assistant uses", () => {
    const tools = createModuleTools(env as never);
    const summary = tools.find((tool) => tool.name === "get_cycle_summary")?.execute({}) as {
      obligations: Array<Record<string, unknown>>;
      creditCard?: unknown;
      creditCards: unknown[];
    };
    expect(Object.keys(summary.obligations[0] ?? {}).sort()).toEqual([
      "actualCents",
      "category",
      "dueDate",
      "expectedCents",
      "fundedSeparately",
      "hasReceipt",
      "id",
      "name",
      "obligationTypeName",
      "paidFromAccountId",
      "paidOn",
      "status",
    ]);
    expect(summary.creditCard).toBeUndefined();
    expect(summary.creditCards.length).toBeGreaterThan(0);
  });
});
