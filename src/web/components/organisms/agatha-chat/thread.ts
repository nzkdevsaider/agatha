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
}

export interface ArchivedConversation {
  id: string;
  startedAt: string;
  messages: ChatMsg[];
}

export function recentTurns(messages: ChatMsg[], turns: number): ChatMsg[] {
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
