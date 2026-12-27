import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Marker, MarkerContent } from "@/components/ui/marker";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useNotifications } from "@/hooks/use-notifications";
import { useI18n } from "@/i18n";
import { HEADER_ACTION_IDS, focusAfterHeaderAction } from "@/lib/header-actions";
import { renderNotification } from "@/lib/notifications";
import { Bell, Inbox } from "lucide-react";
import { useEffect, useState } from "react";
import { type CivilDate, addDays, formatCivilDate } from "../../../core/calendar";
import type { AppNotification } from "../../../core/notifications";
import { ApiError, api } from "../../lib/api";
import { NotificationItem } from "../molecules/notifications/NotificationItem";

const FILTERS = ["all", "unread", "read"] as const;

type Filter = (typeof FILTERS)[number];

interface Confirmation {
  notification: AppNotification;
  actionId: string;
  stale?: { baseLedgerRevision: number; currentLedgerRevision: number };
}

function groupByDay(items: AppNotification[]) {
  const days = new Map<CivilDate, AppNotification[]>();
  for (const item of items) {
    const day = formatCivilDate(new Date(item.deliveredAt ?? 0));
    days.set(day, [...(days.get(day) ?? []), item]);
  }
  return [...days];
}

export function NotificationCenter({
  today,
  refreshKey,
  onMutated,
  onUnreadChange,
}: {
  today: string;
  refreshKey?: unknown;
  onMutated: () => Promise<void>;
  onUnreadChange?: (unread: number) => void;
}) {
  const i18n = useI18n();
  const { t, tc, date } = i18n;
  const { items, error, reload } = useNotifications(refreshKey);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState<{ id: string; actionId: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const unread = (items ?? []).filter((item) => item.readAt === null).length;
  useEffect(() => onUnreadChange?.(unread), [unread, onUnreadChange]);
  const shown = (items ?? []).filter(
    (item) => filter === "all" || (item.readAt === null) === (filter === "unread"),
  );

  async function run(notification: AppNotification, actionId: string, revision?: number) {
    setBusy({ id: notification.id, actionId });
    setFailure(null);
    try {
      await api.runNotificationAction(notification.id, actionId, revision);
      await onMutated();
    } catch (err) {
      if (err instanceof ApiError && err.code === "STALE_REVISION") {
        setConfirmation({
          notification,
          actionId,
          stale: err.details as Confirmation["stale"],
        });
      } else if (err instanceof ApiError && err.code === "SUPERSEDED") {
        setFailure(t("inbox.proposalSuperseded"));
      } else {
        setFailure(err instanceof Error ? err.message : t("notifications.failed"));
      }
    } finally {
      await reload();
      setBusy(null);
    }
  }

  async function markRead(id: string) {
    setFailure(null);
    try {
      await api.markNotificationRead(id);
    } catch (err) {
      setFailure(err instanceof Error ? err.message : t("notifications.failed"));
    }
    await reload();
  }

  function dayLabel(day: CivilDate) {
    if (day === today) return t("notifications.today");
    if (day === addDays(today as CivilDate, -1)) return t("notifications.yesterday");
    return date(day);
  }

  function confirm() {
    if (!confirmation) return;
    const { notification, actionId, stale } = confirmation;
    setConfirmation(null);
    void run(notification, actionId, stale?.currentLedgerRevision);
  }

  function renderBody() {
    if (items === null && !error) {
      return (
        <output className="flex flex-col gap-3">
          <span className="sr-only">{t("bell.loading")}</span>
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </output>
      );
    }
    if (shown.length === 0) {
      return (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Inbox aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>
              {t(filter === "all" ? "bell.empty" : `notifications.empty.${filter}`)}
            </EmptyTitle>
          </EmptyHeader>
        </Empty>
      );
    }
    return groupByDay(shown).map(([day, dayItems]) => (
      <section key={day} className="flex flex-col gap-2">
        <Marker variant="separator">
          <MarkerContent>{dayLabel(day)}</MarkerContent>
        </Marker>
        <ul className="flex flex-col gap-2">
          {dayItems.map((item) => (
            <li key={item.id}>
              <NotificationItem
                notification={item}
                busyActionId={busy?.id === item.id ? busy.actionId : null}
                onAction={(actionId) => {
                  const action = item.actions.find((candidate) => candidate.id === actionId);
                  if (action?.confirm) setConfirmation({ notification: item, actionId });
                  else void run(item, actionId);
                }}
                onMarkRead={() => void markRead(item.id)}
              />
            </li>
          ))}
        </ul>
      </section>
    ));
  }

  const summary = confirmation ? renderNotification(confirmation.notification, i18n).title : "";
  const stale = confirmation?.stale;
  const dismissing = !stale && confirmation?.actionId === "dismiss";
  const confirmationCopy = stale
    ? {
        title: t("inbox.staleTitle"),
        body: t("inbox.staleBody", {
          from: stale.baseLedgerRevision,
          to: stale.currentLedgerRevision,
        }),
        confirm: t("inbox.staleConfirm"),
      }
    : dismissing
      ? {
          title: t("notifications.dismissTitle"),
          body: t("notifications.dismissBody", { summary }),
          confirm: t("notifications.action.dismiss"),
        }
      : {
          title: t("bell.rejectTitle"),
          body: t("bell.rejectBody", { summary }),
          confirm: t("bell.reject"),
        };

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (next || confirmation === null) setOpen(next);
        }}
      >
        <PopoverTrigger
          render={
            <Button
              id={HEADER_ACTION_IDS.notifications}
              variant="ghost"
              size="icon"
              className="relative text-muted-foreground @max-md/header:invisible @max-md/header:absolute @max-md/header:right-0"
              aria-label={tc("bell.trigger", unread)}
            />
          }
        >
          <Bell aria-hidden="true" />
          {unread > 0 && (
            <Badge
              variant="secondary"
              aria-hidden="true"
              className="absolute -top-1 -right-1 min-w-5 justify-center px-1 tabular-nums"
            >
              {unread}
            </Badge>
          )}
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="w-[min(30rem,calc(100vw-1rem))] gap-3 p-3"
          finalFocus={focusAfterHeaderAction}
        >
          <PopoverHeader className="flex-row flex-wrap items-center justify-between gap-2">
            <PopoverTitle>{t("bell.title")}</PopoverTitle>
            <ToggleGroup
              variant="outline"
              size="sm"
              spacing={0}
              aria-label={t("notifications.filter.label")}
              value={[filter]}
              onValueChange={(values) => {
                const next = values[0] as Filter | undefined;
                if (next) setFilter(next);
              }}
            >
              {FILTERS.map((value) => (
                <ToggleGroupItem key={value} value={value}>
                  {t(`notifications.filter.${value}`)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </PopoverHeader>
          <div className="flex max-h-[min(36rem,65vh)] flex-col gap-3 overflow-y-auto">
            {(failure ?? error) && (
              <Alert variant="destructive">
                <AlertDescription className="[overflow-wrap:anywhere]">
                  {failure ?? error}
                </AlertDescription>
              </Alert>
            )}
            {renderBody()}
          </div>
        </PopoverContent>
      </Popover>

      <AlertDialog
        open={confirmation !== null}
        onOpenChange={(next) => {
          if (!next) setConfirmation(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmationCopy.title}</AlertDialogTitle>
            <AlertDialogDescription className="[overflow-wrap:anywhere]">
              {confirmationCopy.body}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("records.cancel")}</AlertDialogCancel>
            <AlertDialogAction variant={stale ? "default" : "destructive"} onClick={confirm}>
              {confirmationCopy.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
