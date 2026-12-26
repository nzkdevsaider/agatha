import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { MessageScrollerItem } from "@/components/ui/message-scroller";
import { useCatalogRefresh } from "@/lib/catalog-events";
import { cn } from "@/lib/utils";
import { ArrowUpIcon, ImagePlusIcon, SquareIcon, XIcon } from "lucide-react";
import { type RefObject, useEffect, useRef } from "react";
import { z } from "zod";
import { useI18n } from "../../../i18n";
import { fv, useZodForm } from "../../../lib/zod-form";
import { ChatMessages } from "./ChatMessages";
import { WaitingMarker } from "./WaitingMarker";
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
  const { details, retry } = session;
  const { attachments, addFiles, removeAttachment, imagesFor } = session;
  const { capabilities, loadCapabilities } = session;
  const fileRef = useRef<HTMLInputElement>(null);
  const noVision = capabilities?.vision === false;
  const { syncProposalStatuses } = session;
  const form = useZodForm(messageSchema, {
    message: input || (session.attachments.length ? t("ai.imageDefaultPrompt") : ""),
  });
  const coarsePointer = window.matchMedia("(pointer: coarse)").matches;

  useEffect(() => {
    void syncProposalStatuses();
  }, [syncProposalStatuses]);
  useCatalogRefresh(syncProposalStatuses);

  useEffect(() => {
    void loadCapabilities();
  }, [loadCapabilities]);

  const attach = (files: Iterable<File>) => {
    if (!noVision) void addFiles(files);
  };

  const messageIsEmpty = input.trim().length === 0 && attachments.length === 0;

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
                  onClick={() => {
                    if (key !== "ai.starter3") return void send(t(key));
                    setInput(t("ai.starter3Draft"));
                    composerRef.current?.focus();
                  }}
                  className="h-auto md:h-auto w-full justify-start py-2 text-left font-normal whitespace-normal"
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
            details={details}
            onReloadDetails={() => void syncProposalStatuses()}
            onRetry={(id) => void retry(id)}
            imagesFor={imagesFor}
            sending={sending}
            trailing={
              sending && (
                <MessageScrollerItem messageId="pending">
                  <WaitingMarker />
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
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          attach(event.dataTransfer.files);
        }}
        className="p-3 pt-2"
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          hidden
          onChange={(event) => {
            attach(event.target.files ?? []);
            event.target.value = "";
          }}
        />
        <Field data-invalid={form.invalid("message")}>
          <FieldLabel htmlFor={form.field("message").id} className="sr-only">
            {t("ai.inputLabel")}
          </FieldLabel>
          <InputGroup>
            {attachments.length > 0 && (
              <InputGroupAddon align="block-start" className="flex-col items-stretch">
                <AttachmentGroup>
                  {attachments.map((attached) => (
                    <Attachment
                      key={attached.id}
                      size="sm"
                      className="h-14 items-stretch overflow-hidden pr-2 has-data-[slot=attachment-content]:p-0 has-data-[slot=attachment-content]:pr-2 has-data-[slot=attachment-media]:p-0 has-data-[slot=attachment-media]:pr-2"
                    >
                      <AttachmentMedia
                        variant="image"
                        className="h-full rounded-none group-data-[size=sm]/attachment:w-14"
                      >
                        <img src={attached.dataUrl} alt="" data-private-media />
                      </AttachmentMedia>
                      <AttachmentContent className="self-center">
                        <AttachmentTitle className="max-w-28">{attached.name}</AttachmentTitle>
                      </AttachmentContent>
                      <AttachmentActions className="self-center">
                        <AttachmentAction
                          type="button"
                          aria-label={t("ai.imageRemove", { name: attached.name })}
                          onClick={() => removeAttachment(attached.id)}
                        >
                          <XIcon aria-hidden="true" />
                        </AttachmentAction>
                      </AttachmentActions>
                    </Attachment>
                  ))}
                </AttachmentGroup>
                {capabilities?.vision === null && (
                  <p className="text-xs font-normal text-pretty">{t("ai.imageUnverified")}</p>
                )}
              </InputGroupAddon>
            )}
            <InputGroupTextarea
              {...form.field("message")}
              ref={composerRef}
              rows={1}
              autoComplete="off"
              enterKeyHint={coarsePointer ? "enter" : "send"}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onPaste={(event) => {
                if (event.clipboardData.files.length === 0) return;
                event.preventDefault();
                attach(event.clipboardData.files);
              }}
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
            <InputGroupAddon align="block-end" className="justify-end">
              <InputGroupButton
                size="icon-sm"
                aria-label={t(noVision ? "ai.imageUnsupported" : "ai.imageAttach")}
                title={t(noVision ? "ai.imageUnsupported" : "ai.imageAttach")}
                aria-disabled={noVision || sending}
                onClick={() => {
                  if (!noVision && !sending) fileRef.current?.click();
                }}
                className={cn("aria-disabled:opacity-50", messages.length > 0 && "mr-auto")}
              >
                <ImagePlusIcon aria-hidden="true" />
              </InputGroupButton>
              {messages.length === 0 && (
                <InputGroupText className="mr-auto text-xs pointer-coarse:invisible">
                  {t("ai.composerHint")}
                </InputGroupText>
              )}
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
