import { Badge } from "@/components/ui/badge";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { Message, MessageContent, MessageFooter } from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Spinner } from "@/components/ui/spinner";
import { CheckIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "../../i18n";
import { Markdown } from "./Markdown";
import { ProposalDiff } from "./ProposalDiff";
import type { ChatMsg, ChatProposal } from "./useChatSession";

type Decide = (proposalId: string, decision: "approve" | "reject") => void;

function ProposalCard({
  proposal,
  onDecide,
  busy,
}: {
  proposal: ChatProposal;
  onDecide?: Decide;
  busy: boolean;
}) {
  const { t } = useI18n();
  const actionable = proposal.status === "pending" && onDecide;

  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 font-medium [overflow-wrap:anywhere]">{proposal.summary}</p>
        <Badge variant={proposal.status === "approved" ? "default" : "secondary"}>
          {t(`ai.proposalStatus.${proposal.status}`)}
        </Badge>
      </div>
      {proposal.status === "pending" && <ProposalDiff proposalId={proposal.id} />}
      {actionable ? (
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => onDecide(proposal.id, "reject")}
          >
            <XIcon data-icon="inline-start" aria-hidden="true" />
            {t("ai.proposalReject")}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => onDecide(proposal.id, "approve")}
          >
            {busy ? (
              <Spinner data-icon="inline-start" aria-hidden="true" />
            ) : (
              <CheckIcon data-icon="inline-start" aria-hidden="true" />
            )}
            {t("ai.proposalApprove")}
          </Button>
        </div>
      ) : (
        proposal.status === "pending" && (
          <p className="text-xs text-muted-foreground">{t("ai.proposalInNotifications")}</p>
        )
      )}
    </div>
  );
}

export function ChatMessages({
  messages,
  onDecide,
  deciding,
  trailing,
}: {
  messages: ChatMsg[];
  onDecide?: Decide;
  deciding?: string | null;
  trailing?: ReactNode;
}) {
  const { t } = useI18n();

  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller>
        <MessageScrollerViewport>
          <MessageScrollerContent role="log" aria-live="polite" className="gap-4 p-4">
            {messages.map((m) => (
              <MessageScrollerItem key={m.id} messageId={m.id} scrollAnchor={m.role === "user"}>
                <Message align={m.role === "user" ? "end" : "start"}>
                  <MessageContent>
                    <Bubble
                      variant={m.role === "user" ? "default" : "muted"}
                      align={m.role === "user" ? "end" : "start"}
                      className={m.role === "user" ? undefined : "max-w-full"}
                    >
                      <BubbleContent
                        className={
                          m.role === "user"
                            ? "whitespace-pre-wrap [overflow-wrap:anywhere]"
                            : undefined
                        }
                      >
                        {m.role === "user" ? m.content : <Markdown>{m.content}</Markdown>}
                      </BubbleContent>
                    </Bubble>
                    {m.proposals?.map((proposal) => (
                      <ProposalCard
                        key={proposal.id}
                        proposal={proposal}
                        onDecide={onDecide}
                        busy={deciding === proposal.id}
                      />
                    ))}
                    {m.toolsUsed && m.toolsUsed.length > 0 && (
                      <MessageFooter className="[overflow-wrap:anywhere]">
                        {t("ai.toolsUsed", { tools: [...new Set(m.toolsUsed)].join(", ") })}
                      </MessageFooter>
                    )}
                  </MessageContent>
                </Message>
              </MessageScrollerItem>
            ))}
            {trailing}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  );
}
