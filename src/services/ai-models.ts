import type { AiProvider } from "../core/schemas";

export interface AiModelInfo {
  id: string;
  vision: boolean | null;
  tools: boolean | null;
}

export interface AiEndpoint {
  provider: AiProvider;
  baseUrl: string;
  apiKey: string;
}

const LIST_TIMEOUT_MS = 8000;

const GEMINI_NON_CHAT = /embedding|tts|image|audio|live/;

async function getJson<T>(fetchImpl: typeof fetch, url: string, init: RequestInit): Promise<T> {
  const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(LIST_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

const bearer = (apiKey: string): Record<string, string> =>
  apiKey ? { Authorization: `Bearer ${apiKey}` } : {};

export async function describeOllamaModel(
  fetchImpl: typeof fetch,
  { baseUrl, apiKey }: Omit<AiEndpoint, "provider">,
  id: string,
): Promise<AiModelInfo> {
  const { capabilities } = await getJson<{ capabilities?: string[] }>(
    fetchImpl,
    `${baseUrl.replace(/\/v1$/, "")}/api/show`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", ...bearer(apiKey) },
      body: JSON.stringify({ model: id }),
    },
  );
  return {
    id,
    vision: capabilities ? capabilities.includes("vision") : null,
    tools: capabilities ? capabilities.includes("tools") : null,
  };
}

export async function listModels(
  endpoint: AiEndpoint,
  fetchImpl: typeof fetch,
): Promise<AiModelInfo[]> {
  const { provider, baseUrl, apiKey } = endpoint;
  if (provider === "ollama") {
    const { models = [] } = await getJson<{ models?: Array<{ name: string }> }>(
      fetchImpl,
      `${baseUrl.replace(/\/v1$/, "")}/api/tags`,
      { headers: bearer(apiKey) },
    );
    return Promise.all(models.map(({ name }) => describeOllamaModel(fetchImpl, endpoint, name)));
  }
  if (provider === "gemini") {
    const { models = [] } = await getJson<{
      models?: Array<{ name: string; supportedGenerationMethods?: string[] }>;
    }>(fetchImpl, `${baseUrl.replace(/\/openai$/, "")}/models?pageSize=1000`, {
      headers: { "x-goog-api-key": apiKey },
    });
    return models
      .filter((model) => model.supportedGenerationMethods?.includes("generateContent"))
      .map((model) => model.name.replace(/^models\//, ""))
      .filter((id) => id.startsWith("gemini-") && !GEMINI_NON_CHAT.test(id))
      .map((id) => ({ id, vision: true, tools: true }));
  }
  return [];
}
