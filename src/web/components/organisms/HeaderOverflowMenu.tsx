import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/i18n";
import { HEADER_ACTION_IDS, pressHeaderAction } from "@/lib/header-actions";
import { Bell, EllipsisVertical, History, Search } from "lucide-react";

export function HeaderOverflowMenu({ unread }: { unread: number }) {
  const { t, tc } = useI18n();
  const label =
    unread > 0 ? `${t("header.more")}, ${tc("bell.trigger", unread)}` : t("header.more");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            id={HEADER_ACTION_IDS.overflow}
            variant="ghost"
            size="icon"
            className="relative text-muted-foreground @md/header:hidden"
            aria-label={label}
          />
        }
      >
        <EllipsisVertical aria-hidden="true" />
        {unread > 0 && (
          <Badge
            variant="secondary"
            aria-hidden="true"
            className="absolute -top-1 -right-1 min-w-5 justify-center px-1 tabular-nums"
          >
            {unread}
          </Badge>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onClick={() => pressHeaderAction(HEADER_ACTION_IDS.search)}>
          <Search aria-hidden="true" />
          {t("search.title")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => pressHeaderAction(HEADER_ACTION_IDS.notifications)}>
          <Bell aria-hidden="true" />
          {t("bell.title")}
          {unread > 0 && <span className="ml-auto tabular-nums">{unread}</span>}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => pressHeaderAction(HEADER_ACTION_IDS.history)}>
          <History aria-hidden="true" />
          {t("history.trigger")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
