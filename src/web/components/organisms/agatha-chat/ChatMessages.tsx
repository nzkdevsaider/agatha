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
  useMessageScroller,
} from "@/components/ui/message-scroller";
import { Spinner } from "@/components/ui/spinner";
import { CheckIcon, XIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { useI18n } from "../../../i18n";
import { Markdown } from "../../molecules/Markdown";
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

function ScrollToEndOnSend({ lastUserMessageId }: { lastUserMessageId: string | undefined }) {
  const { scrollToEnd } = useMessageScroller();
  const previousId = useRef(lastUserMessageId);

  useEffect(() => {
    if (previousId.current === lastUserMessageId) return;
    previousId.current = lastUserMessageId;
    scrollToEnd({ behavior: "auto" });
  }, [lastUserMessageId, scrollToEnd]);

  return null;
}

const MS_PER_DAY = 86_400_000;

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function dayLabel(sentAt: Date, locale: string): string {
  const daysAgo = Math.round((startOfLocalDay(new Date()) - startOfLocalDay(sentAt)) / MS_PER_DAY);
  const label =
    daysAgo === 0 || daysAgo === 1
      ? new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-daysAgo, "day")
      : sentAt.toLocaleDateString(locale, { dateStyle: "medium" });
  return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1);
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
  const { t, locale } = useI18n();
  const lastUserMessageId = [...messages].reverse().find((m) => m.role === "user")?.id;

  return (
    <MessageScrollerProvider autoScroll>
      <ScrollToEndOnSend lastUserMessageId={lastUserMessageId} />
      <MessageScroller>
        <MessageScrollerViewport>
          <MessageScrollerContent role="log" aria-live="polite" className="gap-4 p-4">
            {messages.map((m, index) => {
              const sentAt = new Date(m.sentAt);
              const previous = messages[index - 1];
              const startsDay =
                !previous || startOfLocalDay(new Date(previous.sentAt)) !== startOfLocalDay(sentAt);
              return (
                <MessageScrollerItem key={m.id} messageId={m.id}>
                  {startsDay && (
                    <p className="mb-4 text-center text-xs text-muted-foreground">
                      {dayLabel(sentAt, locale)}
                    </p>
                  )}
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
                      <MessageFooter className="gap-1.5 font-normal tabular-nums [overflow-wrap:anywhere]">
                        <time dateTime={m.sentAt}>
                          {sentAt.toLocaleTimeString(locale, { timeStyle: "short" })}
                        </time>
                        {m.toolsUsed && m.toolsUsed.length > 0 && (
                          <span>
                            · {t("ai.toolsUsed", { tools: [...new Set(m.toolsUsed)].join(", ") })}
                          </span>
                        )}
                      </MessageFooter>
                    </MessageContent>
                  </Message>
                </MessageScrollerItem>
              );
            })}
            {trailing}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  );
}
