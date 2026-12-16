import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker";
import { MessageScrollerItem } from "@/components/ui/message-scroller";
import { Spinner } from "@/components/ui/spinner";
import { SendIcon, SquareIcon } from "lucide-react";
import { useEffect } from "react";
import { useI18n } from "../../i18n";
import { ChatMessages } from "./ChatMessages";
import type { ChatSession } from "./useChatSession";

const STARTER_KEYS = ["ai.starter1", "ai.starter2", "ai.starter3"] as const;

export function ChatView({ session }: { session: ChatSession }) {
  const { t } = useI18n();
  const { messages, input, setInput, sending, deciding, error, send, stop, decide } = session;
  const { syncProposalStatuses } = session;

  useEffect(() => {
    void syncProposalStatuses();
  }, [syncProposalStatuses]);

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
          <ChatMessages
            messages={messages}
            onDecide={(id, decision) => void decide(id, decision)}
            deciding={deciding}
            trailing={
              sending && (
                <MessageScrollerItem messageId="pending">
                  <Marker render={<output />}>
                    <MarkerIcon>
                      <Spinner aria-hidden="true" />
                    </MarkerIcon>
                    <MarkerContent>{t("ai.sending")}</MarkerContent>
                  </Marker>
                </MessageScrollerItem>
              )
            }
          />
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
        {sending ? (
          <Button type="button" variant="outline" onClick={stop}>
            <SquareIcon data-icon="inline-start" aria-hidden="true" />
            {t("ai.stopBtn")}
          </Button>
        ) : (
          <Button type="submit" disabled={!input.trim()}>
            <SendIcon data-icon="inline-start" aria-hidden="true" />
            {t("ai.sendBtn")}
          </Button>
        )}
      </form>
    </div>
  );
}
