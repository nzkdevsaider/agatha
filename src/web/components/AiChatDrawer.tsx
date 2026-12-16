import { Alert, AlertDescription } from "@/components/ui/alert";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker";
import { Message, MessageContent, MessageFooter } from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CircleCheckIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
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

type DrawerTab = "chat" | "connection";

const STARTER_KEYS = ["ai.starter1", "ai.starter2", "ai.starter3"] as const;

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
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("chat");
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
  const [connError, setConnError] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    try {
      const cfg = await api.getAiConfig();
      setConfig(cfg);
      setBaseUrl(cfg.baseUrl);
      setModel(cfg.model);
      setRedactPii(cfg.redactPii);
    } catch (err) {
      setConnError(err instanceof Error ? err.message : t("ai.unknownError"));
    }
  }, [t]);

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
      setChatError(err instanceof Error ? err.message : t("ai.chatFailed"));
    } finally {
      setSending(false);
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setConnError(null);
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
      toast.add({ title: t("manage.savedNotice"), type: "success" });
    } catch (err) {
      setConnError(err instanceof Error ? err.message : t("ai.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  async function handleTestConnection() {
    setConnError(null);
    setTesting(true);
    try {
      const res = await api.testAiConnection();
      if (res.ok) {
        toast.add({ title: tc("ai.connected", res.availableModels.length), type: "success" });
      } else {
        setConnError(t("ai.disconnected", { error: res.error ?? t("ai.unknownError") }));
      }
    } catch (err) {
      setConnError(
        t("ai.disconnected", {
          error: err instanceof Error ? err.message : t("ai.unknownError"),
        }),
      );
    } finally {
      setTesting(false);
    }
  }

  function applyPreset(preset: { baseUrl: string; model: string }) {
    setBaseUrl(preset.baseUrl);
    setModel(preset.model);
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent
        side="right"
        closeLabel={t("common.close")}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
      >
        <SheetHeader className="pr-12">
          <SheetTitle>{t("ai.drawerTitle")}</SheetTitle>
        </SheetHeader>

        <div className="px-4 pb-3">
          <ToggleGroup
            aria-label={t("ai.tabsLabel")}
            variant="outline"
            size="sm"
            value={[drawerTab]}
            onValueChange={(values) => {
              const next = values.find((value): value is DrawerTab => value !== drawerTab);
              if (next) setDrawerTab(next);
            }}
          >
            <ToggleGroupItem value="chat">{t("ai.tabChat")}</ToggleGroupItem>
            <ToggleGroupItem value="connection">{t("ai.tabConnection")}</ToggleGroupItem>
          </ToggleGroup>
        </div>
        <Separator />

        {drawerTab === "chat" ? (
          <div className="flex min-h-0 flex-1 flex-col">
            {messages.length === 0 ? (
              <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
                <p className="text-sm text-muted-foreground">{t("ai.emptyPrompt")}</p>
                <div className="flex flex-col gap-2">
                  {STARTER_KEYS.map((key) => (
                    <Button
                      key={key}
                      type="button"
                      variant="outline"
                      disabled={sending}
                      onClick={() => void handleSend(t(key))}
                      className="h-auto justify-start py-2 text-left whitespace-normal"
                    >
                      {t(key)}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="min-h-0 flex-1">
                <MessageScrollerProvider autoScroll>
                  <MessageScroller>
                    <MessageScrollerViewport>
                      <MessageScrollerContent role="log" aria-live="polite" className="gap-4 p-4">
                        {messages.map((m) => (
                          <MessageScrollerItem
                            key={m.id}
                            messageId={m.id}
                            scrollAnchor={m.role === "user"}
                          >
                            <Message align={m.role === "user" ? "end" : "start"}>
                              <MessageContent>
                                <Bubble
                                  variant={m.role === "user" ? "default" : "muted"}
                                  align={m.role === "user" ? "end" : "start"}
                                  className={m.role === "user" ? undefined : "max-w-full"}
                                >
                                  <BubbleContent className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                                    {m.content}
                                  </BubbleContent>
                                </Bubble>
                                {m.stagedProposalIds && m.stagedProposalIds.length > 0 && (
                                  <Marker>
                                    <MarkerIcon>
                                      <CircleCheckIcon />
                                    </MarkerIcon>
                                    <MarkerContent>
                                      {tc("ai.proposalsStaged", m.stagedProposalIds.length)}
                                    </MarkerContent>
                                  </Marker>
                                )}
                                {m.toolsUsed && m.toolsUsed.length > 0 && (
                                  <MessageFooter className="[overflow-wrap:anywhere]">
                                    {t("ai.toolsUsed", { tools: m.toolsUsed.join(", ") })}
                                  </MessageFooter>
                                )}
                              </MessageContent>
                            </Message>
                          </MessageScrollerItem>
                        ))}
                        {sending && (
                          <MessageScrollerItem messageId="pending">
                            <Marker render={<output />}>
                              <MarkerIcon>
                                <Spinner aria-hidden="true" />
                              </MarkerIcon>
                              <MarkerContent>{t("ai.sending")}</MarkerContent>
                            </Marker>
                          </MessageScrollerItem>
                        )}
                      </MessageScrollerContent>
                    </MessageScrollerViewport>
                    <MessageScrollerButton />
                  </MessageScroller>
                </MessageScrollerProvider>
              </div>
            )}

            {chatError && (
              <div className="px-3 pt-3">
                <Alert variant="destructive">
                  <AlertDescription className="[overflow-wrap:anywhere]">
                    {chatError}
                  </AlertDescription>
                </Alert>
              </div>
            )}

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void handleSend();
              }}
              className="flex items-end gap-2 border-t p-3"
            >
              <Field className="min-w-0 flex-1">
                <FieldLabel htmlFor="ai-message" className="sr-only">
                  {t("ai.inputLabel")}
                </FieldLabel>
                <Input
                  id="ai-message"
                  type="text"
                  autoComplete="off"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder={t("ai.inputPlaceholder")}
                  readOnly={sending}
                />
              </Field>
              <Button type="submit" disabled={sending || !input.trim()}>
                {sending && <Spinner data-icon="inline-start" aria-hidden="true" />}
                {t("ai.sendBtn")}
              </Button>
            </form>
          </div>
        ) : (
          <form
            onSubmit={handleSaveConfig}
            className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4"
          >
            <FieldGroup>
              <FieldSet>
                <FieldLegend variant="label">{t("ai.presetsLabel")}</FieldLegend>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => applyPreset(OLLAMA_PRESET)}
                  >
                    {t("ai.presetOllama")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => applyPreset(GEMINI_PRESET)}
                  >
                    {t("ai.presetGemini")}
                  </Button>
                </div>
              </FieldSet>

              <Field>
                <FieldLabel htmlFor="ai-base-url">{t("ai.baseUrlLabel")}</FieldLabel>
                <Input
                  id="ai-base-url"
                  type="url"
                  required
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="ai-model">{t("ai.modelLabel")}</FieldLabel>
                <Input
                  id="ai-model"
                  type="text"
                  required
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="ai-api-key">{t("ai.apiKeyLabel")}</FieldLabel>
                <Input
                  id="ai-api-key"
                  type="password"
                  autoComplete="off"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                />
                {config && (
                  <FieldDescription>
                    {config.hasApiKey ? t("ai.apiKeySaved") : t("ai.apiKeyNone")}
                  </FieldDescription>
                )}
              </Field>

              <Field orientation="horizontal">
                <Checkbox id="ai-redact-pii" checked={redactPii} onCheckedChange={setRedactPii} />
                <FieldLabel htmlFor="ai-redact-pii" className="font-normal">
                  {t("ai.redactPiiLabel")}
                </FieldLabel>
              </Field>

              {connError && (
                <Alert variant="destructive">
                  <AlertDescription className="[overflow-wrap:anywhere]">
                    {connError}
                  </AlertDescription>
                </Alert>
              )}

              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={saving || testing}>
                  {saving && <Spinner data-icon="inline-start" aria-hidden="true" />}
                  {saving ? t("ai.saving") : t("ai.saveConfigBtn")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving || testing}
                  onClick={() => void handleTestConnection()}
                >
                  {testing && <Spinner data-icon="inline-start" aria-hidden="true" />}
                  {testing ? t("ai.testing") : t("ai.testConnectionBtn")}
                </Button>
              </div>
            </FieldGroup>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}
