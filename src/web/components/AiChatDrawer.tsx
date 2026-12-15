import { Bot, Plug, Send, Settings2, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { useI18n } from "../i18n";
import { type AiPublicConfigView, api } from "../lib/api";
import { MovingBorderButton } from "./ui/moving-border";

interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolsUsed?: string[];
  stagedProposalIds?: string[];
}

export function AiChatDrawer({ onMutated }: { onMutated: () => Promise<void> }) {
  const { locale, t } = useI18n();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"chat" | "connection">("chat");
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Connection state
  const [config, setConfig] = useState<AiPublicConfigView | null>(null);
  const [baseUrl, setBaseUrl] = useState("http://127.0.0.1:11434/v1");
  const [model, setModel] = useState("qwen2.5:7b");
  const [apiKey, setApiKey] = useState("");
  const [redactPii, setRedactPii] = useState(true);
  const [connStatus, setConnStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const loadConfig = useCallback(async () => {
    try {
      const cfg = await api.getAiConfig();
      setConfig(cfg);
      setBaseUrl(cfg.baseUrl);
      setModel(cfg.model);
      setRedactPii(cfg.redactPii);
    } catch {
      // ignore initial config load errors
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadConfig();
    }
  }, [open, loadConfig]);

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
      setChatError(err instanceof Error ? err.message : "AI chat error");
    } finally {
      setSending(false);
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setConnStatus(null);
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
        text: err instanceof Error ? err.message : "Failed to save config",
      });
    }
  }

  async function handleTestConnection() {
    setConnStatus(null);
    try {
      const res = await api.testAiConnection();
      setConnStatus({
        ok: res.ok,
        text: res.ok
          ? t("ai.connected", { count: res.availableModels.length })
          : t("ai.disconnected", { error: res.error ?? "unknown" }),
      });
    } catch (err) {
      setConnStatus({
        ok: false,
        text: t("ai.disconnected", { error: err instanceof Error ? err.message : "network" }),
      });
    }
  }

  return (
    <>
      {/* Floating Bottom-Right Aceternity MovingBorder Trigger */}
      <div className="fixed bottom-5 right-5 z-40">
        <MovingBorderButton
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label={t("ai.drawerTitle")}
          containerClassName="shadow-2xl shadow-sky-500/20"
        >
          <Sparkles className="h-4 w-4 text-sky-400" />
          <span className="text-xs font-semibold">{t("ai.fabLabel")}</span>
        </MovingBorderButton>
      </div>

      {/* Slide-over Drawer */}
      <AnimatePresence>
        {open && (
          <motion.aside
            aria-label={t("ai.drawerTitle")}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="fixed bottom-20 right-5 z-50 flex h-[540px] w-[min(420px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-sky-400" />
                <div>
                  <h2 className="text-xs font-semibold">{t("ai.drawerTitle")}</h2>
                  {config && <p className="text-[10px] text-[var(--text-muted)]">{config.model}</p>}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setDrawerTab("chat")}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                    drawerTab === "chat"
                      ? "bg-sky-500 text-slate-950"
                      : "text-[var(--text-muted)] hover:text-white"
                  }`}
                >
                  {t("ai.tabChat")}
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab("connection")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
                    drawerTab === "connection"
                      ? "bg-sky-500 text-slate-950"
                      : "text-[var(--text-muted)] hover:text-white"
                  }`}
                >
                  <Settings2 className="h-3 w-3" />
                  {t("ai.tabConnection")}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close"
                  className="ml-1 rounded-md p-1 text-[var(--text-muted)] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {drawerTab === "chat" ? (
              <>
                <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
                  {messages.length === 0 && (
                    <div className="space-y-2">
                      <p className="text-[var(--text-muted)]">{t("ai.emptyPrompt")}</p>
                      <div className="flex flex-col gap-1.5 pt-1">
                        {(["ai.starter1", "ai.starter2", "ai.starter3"] as const).map((key) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => void handleSend(t(key))}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-left text-[11px] text-sky-200 hover:border-sky-400/50"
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
                        m.role === "user"
                          ? "ml-8 bg-sky-500/20 text-sky-100"
                          : "mr-4 border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{m.content}</p>
                      {m.toolsUsed && m.toolsUsed.length > 0 && (
                        <p className="mt-1.5 text-[10px] text-[var(--text-muted)]">
                          {t("ai.toolsUsed", { tools: m.toolsUsed.join(", ") })}
                        </p>
                      )}
                      {m.stagedProposalIds && m.stagedProposalIds.length > 0 && (
                        <p className="mt-1 rounded bg-emerald-500/15 px-2 py-1 text-[10px] text-emerald-300">
                          {t("ai.proposalsStaged", { count: m.stagedProposalIds.length })}
                        </p>
                      )}
                    </div>
                  ))}

                  {chatError && (
                    <p role="alert" className="rounded-lg bg-rose-500/15 px-3 py-2 text-rose-300">
                      {chatError}
                    </p>
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSend();
                  }}
                  className="flex items-center gap-2 border-t border-[var(--border-subtle)] p-3"
                >
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={t("ai.inputPlaceholder")}
                    disabled={sending}
                    className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={sending || !input.trim()}
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {sending ? t("ai.sending") : t("ai.sendBtn")}
                  </button>
                </form>
              </>
            ) : (
              <form
                onSubmit={handleSaveConfig}
                className="flex-1 space-y-3 overflow-y-auto p-4 text-xs"
              >
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBaseUrl("http://127.0.0.1:11434/v1");
                      setModel("qwen2.5:7b");
                    }}
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] hover:border-sky-400/50"
                  >
                    {t("ai.presetOllama")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBaseUrl("https://generativelanguage.googleapis.com/v1beta/openai");
                      setModel("gemini-2.5-flash");
                    }}
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] hover:border-sky-400/50"
                  >
                    {t("ai.presetGemini")}
                  </button>
                </div>

                <label className="block">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {t("ai.baseUrlLabel")}
                  </span>
                  <input
                    type="url"
                    required
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] text-[var(--text-muted)]">{t("ai.modelLabel")}</span>
                  <input
                    type="text"
                    required
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {t("ai.apiKeyLabel")}
                  </span>
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={config?.hasApiKey ? "•••••••• (configured)" : ""}
                    className="mt-1 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
                  />
                </label>

                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={redactPii}
                    onChange={(e) => setRedactPii(e.target.checked)}
                  />
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {t("ai.redactPiiLabel")}
                  </span>
                </label>

                <div className="flex gap-2 pt-1">
                  <button
                    type="submit"
                    className="rounded-md bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                  >
                    {t("ai.saveConfigBtn")}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTestConnection()}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-3 py-1.5 text-xs hover:border-sky-400/50"
                  >
                    <Plug className="h-3.5 w-3.5" />
                    {t("ai.testConnectionBtn")}
                  </button>
                </div>

                {connStatus && (
                  <p
                    className={`rounded-lg px-3 py-2 text-[11px] ${
                      connStatus.ok
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-rose-500/15 text-rose-300"
                    }`}
                  >
                    {connStatus.text}
                  </p>
                )}
              </form>
            )}
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
