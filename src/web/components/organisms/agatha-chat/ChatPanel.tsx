import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Maximize2Icon, Minimize2Icon, SettingsIcon, XIcon } from "lucide-react";
import { type ReactNode, type RefObject, useState } from "react";
import { useI18n } from "../../../i18n";
import { AstroidIcon } from "../../icons/astroid";
import { ChatView } from "./ChatView";
import { ConnectionForm } from "./ConnectionForm";
import type { ChatSession } from "./useChatSession";

export function ChatPanel({
  title,
  session,
  composerRef,
  onClose,
  expanded = false,
  onToggleExpanded,
}: {
  title: ReactNode;
  session: ChatSession;
  composerRef: RefObject<HTMLTextAreaElement | null>;
  onClose: () => void;
  expanded?: boolean;
  onToggleExpanded?: () => void;
}) {
  const { t } = useI18n();
  const [showConnection, setShowConnection] = useState(false);
  const expandLabel = t(expanded ? "ai.collapse" : "ai.expand");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2.5 border-b px-3 py-2.5">
        <Avatar size="lg">
          <AvatarFallback className="bg-primary text-primary-foreground">
            <AstroidIcon aria-hidden="true" className="size-5" />
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">{title}</div>
        <div className="-mr-1 flex items-center gap-0.5">
          {onToggleExpanded && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={expandLabel}
              title={expandLabel}
              onClick={onToggleExpanded}
            >
              {expanded ? (
                <Minimize2Icon aria-hidden="true" />
              ) : (
                <Maximize2Icon aria-hidden="true" />
              )}
            </Button>
          )}
          <Button
            type="button"
            variant={showConnection ? "secondary" : "ghost"}
            size="icon-sm"
            aria-label={t("ai.tabConnection")}
            aria-pressed={showConnection}
            title={t("ai.tabConnection")}
            onClick={() => setShowConnection((open) => !open)}
          >
            <SettingsIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("common.close")}
            title={t("common.close")}
            onClick={onClose}
          >
            <XIcon aria-hidden="true" />
          </Button>
        </div>
      </div>
      {showConnection ? (
        <ConnectionForm
          hasHistory={session.messages.length > 0}
          onClearHistory={() => {
            session.clearHistory();
            setShowConnection(false);
          }}
        />
      ) : (
        <ChatView session={session} composerRef={composerRef} />
      )}
    </div>
  );
}
