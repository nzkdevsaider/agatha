import { afterEach, describe, expect, test } from "bun:test";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

let env: TestEnv | undefined;

afterEach(() => {
  env?.cleanup();
  env = undefined;
});

const json = (body: unknown) => ({
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

interface SettingItem {
  key: string;
  module: string;
  type: string;
  value: unknown;
}

describe("settings", () => {
  test("lists module settings with their defaults", async () => {
    env = createTestEnv();
    const res = await createTestApp(env).request("/api/settings");
    expect(res.status).toBe(200);
    const { items } = (await res.json()) as { items: SettingItem[] };
    expect(items).toContainEqual(
      expect.objectContaining({
        key: "obligations.prepareLeadDays",
        module: "obligations",
        type: "number",
        value: 3,
      }),
    );
    expect(items).toContainEqual(
      expect.objectContaining({ key: "general.locale", type: "select", value: "es" }),
    );
    expect(items).toContainEqual(
      expect.objectContaining({ key: "general.privateMode", type: "switch", value: false }),
    );
  });

  test("offers the theme, following the OS by default", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const { items } = (await (await app.request("/api/settings")).json()) as {
      items: SettingItem[];
    };
    expect(items).toContainEqual(
      expect.objectContaining({ key: "general.theme", type: "select", value: "system" }),
    );
    const save = await app.request("/api/settings", {
      method: "PATCH",
      ...json({ key: "general.theme", value: "sepia" }),
    });
    expect(save.status).toBe(400);
  });

  test("turns private mode on and keeps it after a restart", async () => {
    env = createTestEnv();
    const save = await createTestApp(env).request("/api/settings", {
      method: "PATCH",
      ...json({ key: "general.privateMode", value: true }),
    });
    expect(save.status).toBe(200);
    const { items } = (await (await createTestApp(env).request("/api/settings")).json()) as {
      items: SettingItem[];
    };
    expect(items.find((item) => item.key === "general.privateMode")?.value).toBe(true);
  });

  test("saves a setting, keeps it after a restart and audits the change", async () => {
    env = createTestEnv();
    const save = await createTestApp(env).request("/api/settings", {
      method: "PATCH",
      ...json({ key: "obligations.prepareLeadDays", value: 5 }),
    });
    expect(save.status).toBe(200);

    const { items } = (await (await createTestApp(env).request("/api/settings")).json()) as {
      items: SettingItem[];
    };
    expect(items.find((item) => item.key === "obligations.prepareLeadDays")?.value).toBe(5);

    const audit = (await (
      await createTestApp(env).request("/api/audit?actionPrefix=settings")
    ).json()) as { items: Array<{ action: string; entityId: string }> };
    expect(audit.items[0]).toMatchObject({
      action: "settings:update",
      entityId: "obligations.prepareLeadDays",
    });
  });

  test("rejects a value of the wrong type or out of range and an unknown key", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const patch = (body: unknown) =>
      app.request("/api/settings", { method: "PATCH", ...json(body) });
    expect((await patch({ key: "obligations.prepareLeadDays", value: "five" })).status).toBe(400);
    expect((await patch({ key: "obligations.prepareLeadDays", value: 99 })).status).toBe(400);
    expect((await patch({ key: "general.locale", value: "fr" })).status).toBe(400);
    expect((await patch({ key: "nope.unknown", value: 1 })).status).toBe(404);
  });

  test("a missing value is checked against the setting, not rejected as malformed", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const patch = async (body: unknown) => {
      const res = await app.request("/api/settings", { method: "PATCH", ...json(body) });
      return { status: res.status, error: ((await res.json()) as { error: string }).error };
    };
    expect(await patch({ key: "general.privateMode" })).toEqual({
      status: 400,
      error: "SETTING_INVALID",
    });
    expect(await patch({ key: "nope.unknown" })).toEqual({
      status: 404,
      error: "SETTING_NOT_FOUND",
    });
  });
});

describe("AI connection profiles", () => {
  test("saving keeps the model of each provider and survives a restart without exposing the key", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const patch = (body: unknown) =>
      app.request("/api/ai/config", { method: "PATCH", ...json(body) });

    expect(
      (
        await patch({
          provider: "ollama",
          baseUrl: "http://127.0.0.1:11434/v1",
          model: "llama3.1:8b",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await patch({
          provider: "gemini",
          baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
          model: "gemini-2.5-pro",
          apiKey: "secret-key",
          redactPii: false,
        })
      ).status,
    ).toBe(200);

    const restarted = await createTestApp(env).request("/api/ai/config");
    const text = await restarted.text();
    expect(text).not.toContain("secret-key");
    expect(JSON.parse(text)).toMatchObject({
      provider: "gemini",
      model: "gemini-2.5-pro",
      hasApiKey: true,
      redactPii: false,
      profiles: {
        ollama: { baseUrl: "http://127.0.0.1:11434/v1", model: "llama3.1:8b", hasApiKey: false },
        gemini: { model: "gemini-2.5-pro", hasApiKey: true },
      },
    });
  });

  test("switching back to a saved provider restores its model", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const patch = (body: unknown) =>
      app.request("/api/ai/config", { method: "PATCH", ...json(body) });
    await patch({ provider: "ollama", baseUrl: "http://127.0.0.1:11434/v1", model: "llama3.1:8b" });
    await patch({
      provider: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-2.5-pro",
    });
    const back = await patch({ provider: "ollama" });
    expect(await back.json()).toMatchObject({ provider: "ollama", model: "llama3.1:8b" });
  });

  test("rejects a provider outside Ollama, Gemini and Custom", async () => {
    env = createTestEnv();
    const res = await createTestApp(env).request("/api/ai/config", {
      method: "PATCH",
      ...json({ provider: "opencode" }),
    });
    expect(res.status).toBe(400);
  });
});
