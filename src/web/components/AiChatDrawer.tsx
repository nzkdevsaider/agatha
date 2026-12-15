import { Dialog } from "@/components/legacy-dialog";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { type AiPublicConfigView, api } from "../lib/api";

interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolsUsed?: string[];
  stagedProposalIds?: string[];
}

const OLLAMA_PRESET = { baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:7b" };
const GEMINI_PRESET = {
  baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
  model: "gemini-2.5-flash",
};

const fieldClass =
  "w-full rounded-lg border border-line bg-elevated px-3 py-2 text-sm text-fg disabled:opacity-50";
const secondaryButtonClass =
  "rounded-lg border border-line px-3 py-1.5 text-xs hover:bg-elevated disabled:opacity-50";

export function AiChatDrawer({
  open,
  onClose,
  onMutated,
}: {
  open: boolean;
  onClose: () => void;
  onMutated: () => Promise<void>;
}) {
  const { locale, t, tc } = useI18n();
  const [drawerTab, setDrawerTab] = useState<"chat" | "connection">("chat");
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [config, setConfig] = useState<AiPublicConfigView | null>(null);
  const [baseUrl, setBaseUrl] = useState(OLLAMA_PRESET.baseUrl);
  const [model, setModel] = useState(OLLAMA_PRESET.model);
  const [apiKey, setApiKey] = useState("");
  const [redactPii, setRedactPii] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [connStatus, setConnStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const loadConfig = useCallback(async () => {
    try {
      const cfg = await api.getAiConfig();
      setConfig(cfg);
      setBaseUrl(cfg.baseUrl);
      setModel(cfg.model);
      setRedactPii(cfg.redactPii);
    } catch (err) {
      setConnStatus({ ok: false, text: err instanceof Error ? err.message : t("ai.unknownError") });
    }
  }, [t]);

  useEffect(() => {
    if (open) {
      void loadConfig();
    }
  }, [open, loadConfig]);

  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const transcriptLength = messages.length;

  useEffect(() => {
    if (transcriptLength > 0) transcriptEndRef.current?.scrollIntoView({ block: "end" });
  }, [transcriptLength]);

  async function handleSend(textOverride?: string) {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;
    setChatError(null);
    const userMsg: ChatMsg = { id: `u-${Date.now()}`, role: "user", content };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setSending(true);
    try {
      const res = await api.sendAiChat({
        messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        locale,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: res.reply,
          toolsUsed: res.toolsUsed,
          stagedProposalIds: res.stagedProposalIds,
        },
      ]);
      if (res.stagedProposalIds.length > 0) {
        await onMutated();
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : t("ai.chatFailed"));
    } finally {
      setSending(false);
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setConnStatus(null);
    setSaving(true);
    try {
      const updated = await api.updateAiConfig({
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        apiKey: apiKey.trim() || undefined,
        redactPii,
      });
      setConfig(updated);
      setApiKey("");
      setConnStatus({ ok: true, text: t("manage.savedNotice") });
    } catch (err) {
      setConnStatus({
        ok: false,
        text: err instanceof Error ? err.message : t("ai.saveFailed"),
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleTestConnection() {
    setConnStatus(null);
    setTesting(true);
    try {
      const res = await api.testAiConnection();
      setConnStatus({
        ok: res.ok,
        text: res.ok
          ? tc("ai.connected", res.availableModels.length)
          : t("ai.disconnected", { error: res.error ?? t("ai.unknownError") }),
      });
    } catch (err) {
      setConnStatus({
        ok: false,
        text: t("ai.disconnected", {
          error: err instanceof Error ? err.message : t("ai.unknownError"),
        }),
      });
    } finally {
      setTesting(false);
    }
  }

  function applyPreset(preset: { baseUrl: string; model: string }) {
    setBaseUrl(preset.baseUrl);
    setModel(preset.model);
  }

  const tabClass = (active: boolean) =>
    `rounded-lg px-2.5 py-1 text-xs font-medium ${
      active
        ? "bg-primary text-primary-foreground"
        : "text-muted-foreground hover:bg-elevated hover:text-fg"
    }`;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("ai.drawerTitle")}
      className="w-[min(30rem,calc(100vw-2rem))]"
      actions={
        <fieldset className="flex items-center gap-1">
          <legend className="sr-only">{t("ai.tabsLabel")}</legend>
          <button
            type="button"
            aria-pressed={drawerTab === "chat"}
            onClick={() => setDrawerTab("chat")}
            className={tabClass(drawerTab === "chat")}
          >
            {t("ai.tabChat")}
          </button>
          <button
            type="button"
            aria-pressed={drawerTab === "connection"}
            onClick={() => setDrawerTab("connection")}
            className={tabClass(drawerTab === "connection")}
          >
            {t("ai.tabConnection")}
          </button>
        </fieldset>
      }
    >
      {drawerTab === "chat" ? (
        <div className="flex min-h-[22rem] flex-col">
          <div role="log" aria-live="polite" className="flex-1 space-y-3 p-4 text-sm">
            {messages.length === 0 && (
              <div className="space-y-3">
                <p className="text-muted-foreground">{t("ai.emptyPrompt")}</p>
                <div className="flex flex-col gap-2">
                  {(["ai.starter1", "ai.starter2", "ai.starter3"] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      disabled={sending}
                      onClick={() => void handleSend(t(key))}
                      className="rounded-lg border border-line bg-elevated px-3 py-2 text-left text-xs hover:border-line-strong disabled:opacity-50"
                    >
                      {t(key)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl px-3 py-2.5 leading-relaxed ${
                  m.role === "user" ? "ml-8 bg-primary/10" : "mr-4 bg-elevated"
                }`}
              >
                <p className="whitespace-pre-wrap break-words">{m.content}</p>
                {m.toolsUsed && m.toolsUsed.length > 0 && (
                  <p className="mt-2 break-words text-xs text-muted-foreground">
                    {t("ai.toolsUsed", { tools: m.toolsUsed.join(", ") })}
                  </p>
                )}
                {m.stagedProposalIds && m.stagedProposalIds.length > 0 && (
                  <p className="mt-2 rounded-lg bg-positive/10 px-2 py-1 text-xs text-positive">
                    {tc("ai.proposalsStaged", m.stagedProposalIds.length)}
                  </p>
                )}
              </div>
            ))}

            {sending && (
              <output className="block text-xs text-muted-foreground">{t("ai.sending")}</output>
            )}

            {chatError && (
              <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
                {chatError}
              </p>
            )}
            <div ref={transcriptEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="sticky bottom-0 flex items-center gap-2 border-t border-line bg-surface p-3"
          >
            <label className="min-w-0 flex-1">
              <span className="sr-only">{t("ai.inputLabel")}</span>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t("ai.inputPlaceholder")}
                readOnly={sending}
                className={fieldClass}
              />
            </label>
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="shrink-0 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
            >
              {sending ? t("ai.sending") : t("ai.sendBtn")}
            </button>
          </form>
        </div>
      ) : (
        <form onSubmit={handleSaveConfig} className="space-y-4 p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">{t("ai.presetsLabel")}</span>
            <button
              type="button"
              onClick={() => applyPreset(OLLAMA_PRESET)}
              className={secondaryButtonClass}
            >
              {t("ai.presetOllama")}
            </button>
            <button
              type="button"
              onClick={() => applyPreset(GEMINI_PRESET)}
              className={secondaryButtonClass}
            >
              {t("ai.presetGemini")}
            </button>
          </div>

          <div className="space-y-1">
            <label htmlFor="ai-base-url" className="text-xs text-muted-foreground">
              {t("ai.baseUrlLabel")}
            </label>
            <input
              id="ai-base-url"
              type="url"
              required
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              className={fieldClass}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="ai-model" className="text-xs text-muted-foreground">
              {t("ai.modelLabel")}
            </label>
            <input
              id="ai-model"
              type="text"
              required
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className={fieldClass}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="ai-api-key" className="text-xs text-muted-foreground">
              {t("ai.apiKeyLabel")}
            </label>
            <input
              id="ai-api-key"
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className={fieldClass}
            />
            {config && (
              <p className="text-xs text-muted-foreground">
                {config.hasApiKey ? t("ai.apiKeySaved") : t("ai.apiKeyNone")}
              </p>
            )}
          </div>

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={redactPii}
              onChange={(e) => setRedactPii(e.target.checked)}
            />
            <span className="text-xs">{t("ai.redactPiiLabel")}</span>
          </label>

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving || testing}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
            >
              {saving ? t("ai.saving") : t("ai.saveConfigBtn")}
            </button>
            <button
              type="button"
              disabled={saving || testing}
              onClick={() => void handleTestConnection()}
              className={secondaryButtonClass}
            >
              {testing ? t("ai.testing") : t("ai.testConnectionBtn")}
            </button>
          </div>

          {connStatus && (
            <p
              role={connStatus.ok ? "status" : "alert"}
              className={`rounded-lg px-3 py-2 text-xs ${
                connStatus.ok ? "bg-positive/10 text-positive" : "bg-danger/10 text-danger"
              }`}
            >
              {connStatus.text}
            </p>
          )}
        </form>
      )}
    </Dialog>
  );
}
