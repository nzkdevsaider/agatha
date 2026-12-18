import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../../../i18n";
import { ApiError, api } from "../../../lib/api";
import {
  type ArchivedConversation,
  type ChatMsg,
  type ProposalStatus,
  mergeArchivedConversations,
  recentTurns,
} from "./thread";

export type { ChatMsg, ChatProposal, ProposalStatus } from "./thread";

const CURRENT_KEY = "agatha.chat.current";
const LEGACY_ARCHIVE_KEY = "agatha.chat.archive";
const CONTEXT_TURNS = 10;
const MAX_MESSAGE_CHARS = 4000;

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function loadThread(): ChatMsg[] {
  const current = readStored<ChatMsg[]>(CURRENT_KEY, []);
  const archive = readStored<ArchivedConversation[]>(LEGACY_ARCHIVE_KEY, []);
  if (archive.length === 0) return current;
  const thread = mergeArchivedConversations(archive, current);
  if (writeStored(CURRENT_KEY, thread)) localStorage.removeItem(LEGACY_ARCHIVE_KEY);
  return thread;
}

function withProposalStatus(
  messages: ChatMsg[],
  statusById: Map<string, ProposalStatus>,
): ChatMsg[] {
  return messages.map((message) =>
    message.proposals
      ? {
          ...message,
          proposals: message.proposals.map((proposal) => ({
            ...proposal,
            status: statusById.get(proposal.id) ?? proposal.status,
          })),
        }
      : message,
  );
}

const DASHBOARD_LAYOUT_TOOLS = new Set([
  "set_dashboard_layout",
  "undo_dashboard_layout",
  "reset_dashboard_layout",
]);

export function useChatSession(onMutated: () => Promise<void>) {
  const { locale, t } = useI18n();
  const [messages, setMessages] = useState<ChatMsg[]>(loadThread);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    writeStored(CURRENT_KEY, messages);
  }, [messages]);

  async function send(textOverride?: string) {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;
    setError(null);
    const userMessage: ChatMsg = {
      id: `u-${crypto.randomUUID()}`,
      role: "user",
      content,
      sentAt: new Date().toISOString(),
    };
    const history = [...messages, userMessage];
    setMessages(history);
    setInput("");
    setSending(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await api.sendAiChat(
        {
          messages: recentTurns(history, CONTEXT_TURNS).map((m) => ({
            role: m.role,
            content: m.content.slice(0, MAX_MESSAGE_CHARS),
          })),
          locale,
        },
        controller.signal,
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${crypto.randomUUID()}`,
          role: "assistant",
          content: res.reply,
          sentAt: new Date().toISOString(),
          toolsUsed: res.toolsUsed,
          proposals: res.stagedProposals.map((proposal) => ({
            ...proposal,
            status: "pending",
          })),
        },
      ]);
      const dashboardChanged = res.toolsUsed.some((tool) => DASHBOARD_LAYOUT_TOOLS.has(tool));
      if (res.stagedProposals.length > 0 || dashboardChanged) {
        await onMutated();
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : t("ai.chatFailed"));
      }
    } finally {
      abortRef.current = null;
      setSending(false);
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  function clearHistory() {
    abortRef.current?.abort();
    setMessages([]);
    setInput("");
    setError(null);
  }

  async function decide(proposalId: string, decision: "approve" | "reject") {
    setDeciding(proposalId);
    setError(null);
    try {
      if (decision === "approve") await api.approveProposal(proposalId);
      else await api.rejectProposal(proposalId);
      setMessages((prev) =>
        withProposalStatus(
          prev,
          new Map([[proposalId, decision === "approve" ? "approved" : "rejected"]]),
        ),
      );
      await onMutated();
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === "SUPERSEDED"
          ? t("ai.proposalSuperseded")
          : err instanceof ApiError && err.code === "STALE_REVISION"
            ? t("ai.proposalStale")
            : err instanceof Error
              ? err.message
              : t("ai.proposalDecideFailed"),
      );
      await syncProposalStatuses();
    } finally {
      setDeciding(null);
    }
  }

  const syncProposalStatuses = useCallback(async () => {
    const res = await api.getProposals({ limit: 50 }).catch(() => null);
    if (!res) return;
    const statusById = new Map(res.items.map((item) => [item.id, item.status]));
    setMessages((prev) => withProposalStatus(prev, statusById));
  }, []);

  return {
    messages,
    input,
    setInput,
    sending,
    deciding,
    error,
    send,
    stop,
    decide,
    clearHistory,
    syncProposalStatuses,
  };
}

export type ChatSession = ReturnType<typeof useChatSession>;
