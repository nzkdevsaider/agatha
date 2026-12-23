import { DUPLICATES_NOTE } from "../../../../core/duplicates";
import type { SkippedDuplicateView } from "../../../lib/api";

export type ProposalStatus = "pending" | "approved" | "rejected" | "superseded";

export interface ChatProposal {
  id: string;
  summary: string;
  status: ProposalStatus;
}

export interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  sentAt: string;
  toolsUsed?: string[];
  proposals?: ChatProposal[];
  failed?: SendFailure;
  imageCount?: number;
  skippedDuplicates?: SkippedDuplicateView[];
}

export type SendFailure = "error" | "stopped";

export interface ArchivedConversation {
  id: string;
  startedAt: string;
  messages: ChatMsg[];
}

export function contextContent({ content, skippedDuplicates }: ChatMsg): string {
  if (!skippedDuplicates?.length) return content;
  const rows = skippedDuplicates.map(
    (row) => `- ${row.occurredOn} ${row.description} ${row.amountCents} cents ${row.accountId}`,
  );
  return `${content}\n\n${DUPLICATES_NOTE}\n${rows.join("\n")}`;
}

export function markFailed(messages: ChatMsg[], id: string, failed: SendFailure): ChatMsg[] {
  return messages.map((message) => (message.id === id ? { ...message, failed } : message));
}

export function requeue(messages: ChatMsg[], id: string, sentAt: string): ChatMsg[] | null {
  const target = messages.find((message) => message.id === id);
  if (!target?.failed) return null;
  const { failed, ...message } = target;
  return [...messages.filter((other) => other.id !== id), { ...message, sentAt }];
}

export function recentTurns(allMessages: ChatMsg[], turns: number): ChatMsg[] {
  const messages = allMessages.filter((message) => !message.failed);
  let seenTurns = 0;
  for (let index = messages.length - 1; index >= 0; index--) {
    if (messages[index]?.role !== "user") continue;
    seenTurns++;
    if (seenTurns === turns) return messages.slice(index);
  }
  const firstUser = messages.findIndex((message) => message.role === "user");
  return firstUser === -1 ? [] : messages.slice(firstUser);
}

export function mergeArchivedConversations(
  archiveNewestFirst: ArchivedConversation[],
  current: ChatMsg[],
): ChatMsg[] {
  return [
    ...[...archiveNewestFirst].reverse().flatMap((conversation) => conversation.messages),
    ...current,
  ];
}
