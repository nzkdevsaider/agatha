import { describe, expect, test } from "bun:test";
import { listModels } from "../../src/services/ai-models";

type Call = { url: string; headers: Record<string, string>; body?: unknown };

function fakeFetch(calls: Call[], reply: (url: string, body: unknown) => unknown) {
  return (async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string>, body });
    return new Response(JSON.stringify(reply(url, body)), { status: 200 });
  }) as typeof fetch;
}

describe("provider model listing", () => {
  test("Ollama reads each model's capabilities", async () => {
    const calls: Call[] = [];
    const models = await listModels(
      { provider: "ollama", baseUrl: "http://127.0.0.1:11434/v1", apiKey: "" },
      fakeFetch(calls, (url, body) =>
        url.endsWith("/api/tags")
          ? { models: [{ name: "llava:7b" }, { name: "qwen2.5:7b" }] }
          : {
              capabilities:
                (body as { model: string }).model === "llava:7b"
                  ? ["completion", "vision"]
                  : ["completion", "tools"],
            },
      ),
    );
    expect(calls[0]?.url).toBe("http://127.0.0.1:11434/api/tags");
    expect(models).toEqual([
      { id: "llava:7b", vision: true, tools: false },
      { id: "qwen2.5:7b", vision: false, tools: true },
    ]);
  });

  test("Gemini lists only its text generation models, all with vision", async () => {
    const calls: Call[] = [];
    const model = (name: string, methods = ["generateContent"]) => ({
      name: `models/${name}`,
      supportedGenerationMethods: methods,
    });
    const models = await listModels(
      {
        provider: "gemini",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
        apiKey: "key",
      },
      fakeFetch(calls, () => ({
        models: [
          model("gemini-2.5-flash"),
          model("gemini-embedding-001", ["embedContent"]),
          model("gemini-2.5-flash-preview-tts"),
          model("gemini-2.5-flash-image"),
          model("gemma-3-4b-it"),
        ],
      })),
    );
    expect(calls[0]).toMatchObject({
      url: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000",
      headers: { "x-goog-api-key": "key" },
    });
    expect(models).toEqual([{ id: "gemini-2.5-flash", vision: true, tools: true }]);
  });

  test("Custom has no listing", async () => {
    const calls: Call[] = [];
    const models = await listModels(
      { provider: "custom", baseUrl: "https://example.test/v1", apiKey: "" },
      fakeFetch(calls, () => ({})),
    );
    expect(models).toEqual([]);
    expect(calls).toEqual([]);
  });
});
