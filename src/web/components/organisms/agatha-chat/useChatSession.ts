import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../../../i18n";
import { type AiCapabilitiesView, ApiError, type ProposalView, api } from "../../../lib/api";
import {
  type ArchivedConversation,
  type ChatMsg,
  type ProposalStatus,
  contextContent,
  markFailed,
  mergeArchivedConversations,
  recentTurns,
  requeue,
} from "./thread";

export type { ChatMsg, ChatProposal, ProposalStatus } from "./thread";

export type Decision = "approve" | "reject";

export interface Deciding {
  id: string;
  kind: Decision;
}

export interface ProposalDetails {
  status: "loading" | "ready" | "failed";
  byId: Record<string, ProposalView>;
  accountNames: Record<string, string>;
}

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

export interface Attached {
  id: string;
  name: string;
  dataUrl: string;
}

const MAX_IMAGES = 3;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

const readDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

export function useChatSession(onMutated: () => Promise<void>) {
  const { locale, t } = useI18n();
  const [messages, setMessages] = useState<ChatMsg[]>(loadThread);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [deciding, setDeciding] = useState<Deciding | null>(null);
  const [details, setDetails] = useState<ProposalDetails>({
    status: "loading",
    byId: {},
    accountNames: {},
  });
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [attachments, setAttachments] = useState<Attached[]>([]);
  const [capabilities, setCapabilities] = useState<AiCapabilitiesView | null>(null);
  const imagesRef = useRef(new Map<string, string[]>());
  const settledRef = useRef(new Set<string>());

  const loadCapabilities = useCallback(async () => {
    setCapabilities(await api.getAiCapabilities().catch(() => null));
  }, []);

  const imagesFor = useCallback((messageId: string) => imagesRef.current.get(messageId), []);

  async function addFiles(files: Iterable<File>) {
    const images = [...files].filter((file) => file.type.startsWith("image/"));
    if (images.length === 0) return;
    const accepted = images.filter(
      (file) => IMAGE_TYPES.includes(file.type) && file.size <= MAX_IMAGE_BYTES,
    );
    setError(accepted.length < images.length ? t("ai.imageRejected") : null);
    const read = await Promise.all(
      accepted.map(async (file) => ({
        id: crypto.randomUUID(),
        name: file.name,
        dataUrl: await readDataUrl(file),
      })),
    );
    setAttachments((prev) => [...prev, ...read].slice(0, MAX_IMAGES));
  }

  function removeAttachment(id: string) {
    setAttachments((prev) => prev.filter((attached) => attached.id !== id));
  }

  useEffect(() => {
    writeStored(CURRENT_KEY, messages);
  }, [messages]);

  async function send(textOverride?: string) {
    const images = textOverride === undefined ? attachments.map((a) => a.dataUrl) : [];
    const content =
      (textOverride ?? input).trim() || (images.length ? t("ai.imageDefaultPrompt") : "");
    if (!content || sending) return;
    setError(null);
    const userMessage: ChatMsg = {
      id: `u-${crypto.randomUUID()}`,
      role: "user",
      content,
      sentAt: new Date().toISOString(),
      ...(images.length ? { imageCount: images.length } : {}),
    };
    if (images.length) {
      imagesRef.current.set(userMessage.id, images);
      setAttachments([]);
    }
    setInput("");
    await deliver([...messages, userMessage], userMessage.id);
  }

  async function retry(messageId: string) {
    const history = requeue(messages, messageId, new Date().toISOString());
    if (!history || sending) return;
    setError(null);
    await deliver(history, messageId);
  }

  async function deliver(history: ChatMsg[], messageId: string) {
    setMessages(history);
    setSending(true);
    const controller = new AbortController();
    abortRef.current = controller;
    const context = recentTurns(history, CONTEXT_TURNS);
    const carrier = [...context]
      .reverse()
      .find((m) => imagesRef.current.has(m.id) && !settledRef.current.has(m.id))?.id;
    try {
      const res = await api.sendAiChat(
        {
          messages: context.map((m) => ({
            role: m.role,
            content: contextContent(m).slice(0, MAX_MESSAGE_CHARS),
            ...(m.id === carrier ? { images: imagesRef.current.get(m.id) } : {}),
            ...(m.imageCount ? { hadImages: true } : {}),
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
          skippedDuplicates: res.skippedDuplicates,
        },
      ]);
      if (res.stagedProposals.length > 0) {
        for (const id of imagesRef.current.keys()) settledRef.current.add(id);
      }
      const dashboardChanged = res.toolsUsed.some((tool) => DASHBOARD_LAYOUT_TOOLS.has(tool));
      if (res.stagedProposals.length > 0) void syncProposalStatuses();
      if (res.stagedProposals.length > 0 || dashboardChanged) {
        await onMutated();
      }
    } catch (err) {
      const reason = controller.signal.aborted ? "stopped" : "error";
      setMessages((prev) => markFailed(prev, messageId, reason));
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
    setAttachments([]);
    imagesRef.current.clear();
    settledRef.current.clear();
  }

  async function decide(proposalId: string, decision: Decision) {
    setDeciding({ id: proposalId, kind: decision });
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
      await syncProposalStatuses();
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
    setDetails((prev) => (prev.status === "failed" ? { ...prev, status: "loading" } : prev));
    try {
      const [proposals, accounts] = await Promise.all([
        api.getProposals({ limit: 50 }),
        api.getAccounts(),
      ]);
      const statusById = new Map(proposals.items.map((item) => [item.id, item.status]));
      setMessages((prev) => withProposalStatus(prev, statusById));
      setDetails({
        status: "ready",
        byId: Object.fromEntries(proposals.items.map((item) => [item.id, item])),
        accountNames: Object.fromEntries(accounts.items.map((a) => [a.id, a.name])),
      });
    } catch {
      setDetails((prev) => ({ ...prev, status: "failed" }));
    }
  }, []);

  return {
    messages,
    input,
    setInput,
    sending,
    deciding,
    details,
    error,
    send,
    retry,
    stop,
    decide,
    clearHistory,
    syncProposalStatuses,
    attachments,
    addFiles,
    removeAttachment,
    imagesFor,
    capabilities,
    loadCapabilities,
  };
}

export type ChatSession = ReturnType<typeof useChatSession>;
