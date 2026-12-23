import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { AiChatService } from "../../src/services/ai-chat-service";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

describe("AI connection test", () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  afterEach(() => {
    env.cleanup();
  });

  function recordingFetch(calls: Array<{ url: string; auth?: string }>) {
    return (async (url: string, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url, auth: headers.Authorization });
      return new Response(JSON.stringify({ data: [{ id: "gemini-2.5-flash" }] }), { status: 200 });
    }) as typeof fetch;
  }

  test("tests the draft connection without changing the saved one", async () => {
    const calls: Array<{ url: string; auth?: string }> = [];
    const ai = new AiChatService(
      env,
      { baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:7b" },
      recordingFetch(calls),
    );

    const res = await ai.testConnection({
      provider: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
      model: "gemini-2.5-flash",
      apiKey: "draft-key",
    });

    expect(res).toMatchObject({
      ok: true,
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-2.5-flash",
    });
    expect(calls).toEqual([
      {
        url: "https://generativelanguage.googleapis.com/v1beta/openai/models",
        auth: "Bearer draft-key",
      },
    ]);
    expect(ai.getPublicConfig()).toMatchObject({
      provider: "ollama",
      baseUrl: "http://127.0.0.1:11434/v1",
    });
  });

  test("reuses the saved key of the drafted provider when the key field is blank", async () => {
    const calls: Array<{ url: string; auth?: string }> = [];
    const ai = new AiChatService(env, undefined, recordingFetch(calls));
    ai.updateConfig({
      provider: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-2.5-flash",
      apiKey: "saved-key",
    });
    ai.updateConfig({ provider: "ollama", baseUrl: "http://127.0.0.1:11434/v1" });

    await ai.testConnection({ provider: "gemini", model: "gemini-2.5-flash" });

    expect(calls[0]).toEqual({
      url: "https://generativelanguage.googleapis.com/v1beta/openai/models",
      auth: "Bearer saved-key",
    });
  });

  test("moves a connection saved with a removed provider to Custom", () => {
    env.settingsService.write("ai.connection", {
      provider: "opencode",
      redactPii: true,
      profiles: {
        opencode: { baseUrl: "https://example.test/v1", model: "glm-5.3", apiKey: "saved-key" },
      },
    });

    const config = new AiChatService(env).getPublicConfig();

    expect(config).toMatchObject({
      provider: "custom",
      baseUrl: "https://example.test/v1",
      model: "glm-5.3",
      hasApiKey: true,
    });
    expect(Object.keys(config.profiles)).toEqual(["custom"]);
  });

  test("without a draft it tests the saved connection", async () => {
    const calls: Array<{ url: string; auth?: string }> = [];
    const ai = new AiChatService(
      env,
      { baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:7b" },
      recordingFetch(calls),
    );

    await ai.testConnection();

    expect(calls[0]?.url).toBe("http://127.0.0.1:11434/v1/models");
  });
});
