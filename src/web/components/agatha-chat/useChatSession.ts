import { useState } from "react";
import { useI18n } from "../../i18n";
import { api } from "../../lib/api";

export interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolsUsed?: string[];
  stagedProposalIds?: string[];
}

export function useChatSession(onMutated: () => Promise<void>) {
  const { locale, t } = useI18n();
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(textOverride?: string) {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;
    setError(null);
    const userMessage: ChatMsg = { id: `u-${Date.now()}`, role: "user", content };
    const history = [...messages, userMessage];
    setMessages(history);
    setInput("");
    setSending(true);
    try {
      const res = await api.sendAiChat({
        messages: history.map((m) => ({ role: m.role, content: m.content })),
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
      setError(err instanceof Error ? err.message : t("ai.chatFailed"));
    } finally {
      setSending(false);
    }
  }

  return { messages, input, setInput, sending, error, send };
}

export type ChatSession = ReturnType<typeof useChatSession>;
