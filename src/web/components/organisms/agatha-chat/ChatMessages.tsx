import { Attachment, AttachmentGroup, AttachmentMedia } from "@/components/ui/attachment";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { Marker, MarkerContent } from "@/components/ui/marker";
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
import { ArrowDownIcon, RotateCcwIcon } from "lucide-react";
import { motion } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useI18n } from "../../../i18n";
import { Markdown } from "../../molecules/Markdown";
import { ChatProposalCard, type Decide } from "./ChatProposalCard";
import { toolLabelKeys } from "./tool-labels";
import type { ChatMsg, Deciding, ProposalDetails } from "./useChatSession";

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
  details,
  onReloadDetails,
  onRetry,
  imagesFor,
  sending = false,
  trailing,
}: {
  messages: ChatMsg[];
  onDecide?: Decide;
  deciding?: Deciding | null;
  details: ProposalDetails;
  onReloadDetails: () => void;
  onRetry: (messageId: string) => void;
  imagesFor?: (messageId: string) => string[] | undefined;
  sending?: boolean;
  trailing?: ReactNode;
}) {
  const { t, tc, locale, date, money } = useI18n();
  const lastUserMessageId = [...messages].reverse().find((m) => m.role === "user")?.id;
  const [mountedAt] = useState(() => Date.now());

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
                    <Marker variant="separator" className="mb-4 text-xs">
                      <MarkerContent>{dayLabel(sentAt, locale)}</MarkerContent>
                    </Marker>
                  )}
                  <motion.div
                    initial={sentAt.getTime() >= mountedAt ? { opacity: 0, y: 4 } : false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                  >
                    <Message align={m.role === "user" ? "end" : "start"}>
                      <MessageContent>
                        {m.imageCount &&
                          (imagesFor?.(m.id) ? (
                            <AttachmentGroup className="self-end">
                              {imagesFor(m.id)?.map((url, position) => (
                                <Attachment key={url} orientation="vertical">
                                  <AttachmentMedia variant="image">
                                    <img
                                      src={url}
                                      alt={t("ai.imageAlt", { position: position + 1 })}
                                      data-private-media
                                    />
                                  </AttachmentMedia>
                                </Attachment>
                              ))}
                            </AttachmentGroup>
                          ) : (
                            <p className="self-end text-xs text-muted-foreground">
                              {tc("ai.imagesNotKept", m.imageCount)}
                            </p>
                          ))}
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
                        {m.skippedDuplicates && m.skippedDuplicates.length > 0 && (
                          <div className="rounded-lg border px-3 py-2 text-sm">
                            <p className="font-medium">{t("ai.duplicatesTitle")}</p>
                            <ul className="mt-1 flex flex-col gap-1 tabular-nums">
                              {m.skippedDuplicates.map((row, position) => (
                                <li
                                  key={`${row.occurredOn}-${position}`}
                                  className="[overflow-wrap:anywhere]"
                                >
                                  <span className="flex flex-wrap gap-x-3">
                                    <span>{date(row.occurredOn)}</span>
                                    <span>{row.description}</span>
                                    <span>{money(row.amountCents)}</span>
                                  </span>
                                  <span className="block text-xs text-muted-foreground">
                                    {t(
                                      row.match.pending
                                        ? "ai.duplicatePending"
                                        : "ai.duplicateRegistered",
                                      {
                                        description: row.match.description,
                                        date: date(row.match.occurredOn),
                                      },
                                    )}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {m.proposals?.map((proposal) => (
                          <ChatProposalCard
                            key={proposal.id}
                            proposal={proposal}
                            details={details}
                            onReloadDetails={onReloadDetails}
                            onDecide={onDecide}
                            busyKind={deciding?.id === proposal.id ? deciding.kind : null}
                          />
                        ))}
                        <MessageFooter className="flex-wrap gap-x-3 font-normal tabular-nums [overflow-wrap:anywhere]">
                          <time dateTime={m.sentAt}>
                            {sentAt.toLocaleTimeString(locale, { timeStyle: "short" })}
                          </time>
                          {toolLabelKeys(m.toolsUsed).map((key) => (
                            <span key={key}>{t(key)}</span>
                          ))}
                          {m.failed && (
                            <span className="text-destructive">{t(`ai.failed.${m.failed}`)}</span>
                          )}
                          {m.failed && (!m.imageCount || imagesFor?.(m.id)) && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              disabled={sending}
                              onClick={() => onRetry(m.id)}
                            >
                              <RotateCcwIcon data-icon="inline-start" aria-hidden="true" />
                              {t("ai.retry")}
                            </Button>
                          )}
                        </MessageFooter>
                      </MessageContent>
                    </Message>
                  </motion.div>
                </MessageScrollerItem>
              );
            })}
            {trailing}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton>
          <ArrowDownIcon aria-hidden="true" />
          <span className="sr-only">{t("ai.scrollToEnd")}</span>
        </MessageScrollerButton>
      </MessageScroller>
    </MessageScrollerProvider>
  );
}
