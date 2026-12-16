import { Alert, AlertDescription } from "@/components/ui/alert";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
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
import { Spinner } from "@/components/ui/spinner";
import { CircleCheckIcon } from "lucide-react";
import { useI18n } from "../../i18n";
import type { ChatSession } from "./useChatSession";

const STARTER_KEYS = ["ai.starter1", "ai.starter2", "ai.starter3"] as const;

export function ChatView({ session }: { session: ChatSession }) {
  const { t, tc } = useI18n();
  const { messages, input, setInput, sending, error, send } = session;

  return (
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
                onClick={() => void send(t(key))}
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

      {error && (
        <div className="px-3 pt-3">
          <Alert variant="destructive">
            <AlertDescription className="[overflow-wrap:anywhere]">{error}</AlertDescription>
          </Alert>
        </div>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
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
  );
}
