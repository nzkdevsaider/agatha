import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker";
import { MessageScrollerItem } from "@/components/ui/message-scroller";
import { Spinner } from "@/components/ui/spinner";
import { ArrowUpIcon, SquareIcon } from "lucide-react";
import { type RefObject, useEffect } from "react";
import { z } from "zod";
import { useI18n } from "../../../i18n";
import { fv, useZodForm } from "../../../lib/zod-form";
import { ChatMessages } from "./ChatMessages";
import type { ChatSession } from "./useChatSession";

const messageSchema = z.object({ message: fv.text(4000) });

const STARTER_KEYS = ["ai.starter1", "ai.starter2", "ai.starter3"] as const;

export function ChatView({
  session,
  composerRef,
}: {
  session: ChatSession;
  composerRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const { t } = useI18n();
  const { messages, input, setInput, sending, deciding, error, send, stop, decide } = session;
  const { syncProposalStatuses } = session;
  const form = useZodForm(messageSchema, { message: input });
  const coarsePointer = window.matchMedia("(pointer: coarse)").matches;

  useEffect(() => {
    void syncProposalStatuses();
  }, [syncProposalStatuses]);

  const messageIsEmpty = input.trim().length === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {messages.length === 0 ? (
        <div className="flex flex-1 flex-col justify-end gap-3 overflow-y-auto p-4">
          <p className="text-sm text-pretty text-muted-foreground">{t("ai.emptyPrompt")}</p>
          <ul className="flex flex-col gap-1.5" aria-label={t("ai.startersLabel")}>
            {STARTER_KEYS.map((key) => (
              <li key={key}>
                <Button
                  type="button"
                  variant="outline"
                  disabled={sending}
                  onClick={() => void send(t(key))}
                  className="h-auto w-full justify-start py-2 text-left font-normal whitespace-normal"
                >
                  {t(key)}
                </Button>
              </li>
            ))}
          </ul>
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
        ref={form.formRef}
        noValidate
        onSubmit={form.handleSubmit(() => {
          form.reset();
          void send();
        })}
        className="p-3 pt-2"
      >
        <Field data-invalid={form.invalid("message")}>
          <FieldLabel htmlFor={form.field("message").id} className="sr-only">
            {t("ai.inputLabel")}
          </FieldLabel>
          <InputGroup>
            <InputGroupTextarea
              {...form.field("message")}
              ref={composerRef}
              rows={1}
              autoComplete="off"
              enterKeyHint={coarsePointer ? "enter" : "send"}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.shiftKey || coarsePointer) return;
                event.preventDefault();
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (!sending) form.formRef.current?.requestSubmit();
              }}
              placeholder={t("ai.inputPlaceholder")}
              readOnly={sending}
              className="max-h-40 min-h-0"
            />
            <InputGroupAddon align="block-end" className="justify-between">
              <InputGroupText className="text-xs pointer-coarse:invisible">
                {t("ai.composerHint")}
              </InputGroupText>
              {sending ? (
                <InputGroupButton
                  variant="outline"
                  size="icon-sm"
                  aria-label={t("ai.stopBtn")}
                  title={t("ai.stopBtn")}
                  onClick={stop}
                >
                  <SquareIcon aria-hidden="true" />
                </InputGroupButton>
              ) : (
                <InputGroupButton
                  type="submit"
                  variant="default"
                  size="icon-sm"
                  aria-label={t("ai.sendBtn")}
                  title={t("ai.sendBtn")}
                  aria-disabled={messageIsEmpty}
                  onClick={(event) => {
                    if (messageIsEmpty) event.preventDefault();
                  }}
                  className="aria-disabled:opacity-50"
                >
                  <ArrowUpIcon aria-hidden="true" />
                </InputGroupButton>
              )}
            </InputGroupAddon>
          </InputGroup>
          <FieldError id={form.errorId("message")}>{form.error("message")}</FieldError>
        </Field>
      </form>
    </div>
  );
}
