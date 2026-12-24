import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n";
import { renderNotification } from "@/lib/notifications";
import { LOCALE_TAGS, cn } from "@/lib/utils";
import { Check, CircleAlert, Info, TriangleAlert } from "lucide-react";
import type { AppNotification, NotificationSeverity } from "../../../../core/notifications";
import { Markdown } from "../Markdown";

const SEVERITY_ICON: Record<NotificationSeverity, { icon: typeof Info; tone: string }> = {
  critical: { icon: CircleAlert, tone: "text-destructive" },
  warning: { icon: TriangleAlert, tone: "text-warning" },
  info: { icon: Info, tone: "text-muted-foreground" },
};

export function NotificationItem({
  notification,
  busyActionId,
  onAction,
  onMarkRead,
}: {
  notification: AppNotification;
  busyActionId: string | null;
  onAction: (actionId: string) => void;
  onMarkRead: () => void;
}) {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const { title, description, actions } = renderNotification(notification, i18n);
  const { icon: Icon, tone } = SEVERITY_ICON[notification.severity];
  const unread = notification.readAt === null;
  const resolved = notification.resolvedAt !== null;
  const time = notification.deliveredAt
    ? new Intl.DateTimeFormat(LOCALE_TAGS[locale], {
        timeStyle: "short",
        timeZone: "America/Panama",
      }).format(new Date(notification.deliveredAt))
    : "";

  return (
    <article
      aria-label={title}
      className={cn("flex gap-2 rounded-lg border p-3 text-sm", unread && "bg-muted/50")}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", tone)} aria-hidden="true" />
      <span className="sr-only">{t(`notifications.severity.${notification.severity}`)}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start gap-2">
          <h3 className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{title}</h3>
          {unread && (
            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary">
              <span className="sr-only">{t("notifications.unread")}</span>
            </span>
          )}
        </div>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1 tabular-nums">
            <Markdown>{description}</Markdown>
          </div>
          {notification.thumbnailUrl && (
            <img
              src={notification.thumbnailUrl}
              alt=""
              className="size-14 shrink-0 rounded-md border object-cover"
              onError={(event) => {
                event.currentTarget.hidden = true;
              }}
            />
          )}
        </div>
        {!resolved && actions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {actions.map((action) =>
              action.href ? (
                <a
                  key={action.id}
                  href={action.href}
                  className={buttonVariants({ variant: action.variant, size: "sm" })}
                >
                  {action.label}
                </a>
              ) : (
                <Button
                  key={action.id}
                  variant={action.variant}
                  size="sm"
                  disabled={busyActionId !== null}
                  onClick={() => onAction(action.id)}
                >
                  {busyActionId === action.id && (
                    <Spinner data-icon="inline-start" aria-hidden="true" />
                  )}
                  {action.label}
                  <span className="sr-only"> {title}</span>
                </Button>
              ),
            )}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-2">
            <time dateTime={notification.deliveredAt ?? undefined}>{time}</time>
            {resolved && <Badge variant="secondary">{t("notifications.resolved")}</Badge>}
          </span>
          {unread && (
            <Button variant="ghost" size="sm" onClick={onMarkRead}>
              <Check data-icon="inline-start" aria-hidden="true" />
              {t("notifications.markRead")}
              <span className="sr-only"> {title}</span>
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
