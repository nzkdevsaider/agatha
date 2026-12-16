import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SquarePenIcon, XIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useI18n } from "../../i18n";
import { ChatView } from "./ChatView";
import { ConnectionForm } from "./ConnectionForm";
import { HistoryView } from "./HistoryView";
import type { ChatSession } from "./useChatSession";

type PanelTab = "chat" | "history" | "connection";

export function ChatPanel({
  title,
  session,
  onClose,
}: {
  title: ReactNode;
  session: ChatSession;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [tab, setTab] = useState<PanelTab>("chat");

  return (
    <>
      <div className="flex items-center justify-between gap-2 p-3 pb-2">
        {title}
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("ai.newConversation")}
            title={t("ai.newConversation")}
            disabled={session.messages.length === 0}
            onClick={() => {
              session.newConversation();
              setTab("chat");
            }}
          >
            <SquarePenIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("common.close")}
            onClick={onClose}
          >
            <XIcon aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className="px-3 pb-3">
        <ToggleGroup
          aria-label={t("ai.tabsLabel")}
          variant="outline"
          size="sm"
          value={[tab]}
          onValueChange={(values) => {
            const next = values.find((value): value is PanelTab => value !== tab);
            if (next) setTab(next);
          }}
        >
          <ToggleGroupItem value="chat">{t("ai.tabChat")}</ToggleGroupItem>
          <ToggleGroupItem value="history">{t("ai.tabHistory")}</ToggleGroupItem>
          <ToggleGroupItem value="connection">{t("ai.tabConnection")}</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <Separator />
      {tab === "chat" && <ChatView session={session} />}
      {tab === "history" && <HistoryView archive={session.archive} />}
      {tab === "connection" && <ConnectionForm />}
    </>
  );
}
