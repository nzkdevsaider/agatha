import { Button } from "@/components/ui/button";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { ChevronLeftIcon } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../../i18n";
import { ChatMessages } from "./ChatMessages";
import type { ArchivedConversation } from "./useChatSession";

export function HistoryView({ archive }: { archive: ArchivedConversation[] }) {
  const { t, tc, locale } = useI18n();
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = archive.find((conversation) => conversation.id === openId);
  const formatDate = (iso: string) =>
    new Date(iso).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });

  if (opened) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center gap-2 border-b px-2 py-1.5">
          <Button type="button" variant="ghost" size="sm" onClick={() => setOpenId(null)}>
            <ChevronLeftIcon data-icon="inline-start" aria-hidden="true" />
            {t("ai.historyBack")}
          </Button>
          <span className="truncate text-xs text-muted-foreground">
            {formatDate(opened.startedAt)}
          </span>
        </div>
        <div className="min-h-0 flex-1">
          <ChatMessages messages={opened.messages} />
        </div>
      </div>
    );
  }

  if (archive.length === 0) {
    return (
      <Empty className="flex-1">
        <EmptyHeader>
          <EmptyTitle>{t("ai.historyEmpty")}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
      <p className="px-2 py-1 text-xs text-muted-foreground">{t("ai.historyNote")}</p>
      {archive.map((conversation) => {
        const firstQuestion = conversation.messages.find((m) => m.role === "user")?.content ?? "";
        return (
          <Button
            key={conversation.id}
            type="button"
            variant="ghost"
            onClick={() => setOpenId(conversation.id)}
            className="h-auto flex-col items-start gap-0.5 py-2 text-left whitespace-normal"
          >
            <span className="line-clamp-2 text-sm [overflow-wrap:anywhere]">{firstQuestion}</span>
            <span className="text-xs font-normal text-muted-foreground">
              {formatDate(conversation.startedAt)} ·{" "}
              {tc("ai.historyCount", conversation.messages.length)}
            </span>
          </Button>
        );
      })}
    </div>
  );
}
