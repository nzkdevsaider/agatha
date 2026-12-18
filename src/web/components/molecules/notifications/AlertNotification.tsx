import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CircleAlert, Info, TriangleAlert, X } from "lucide-react";
import { useI18n } from "../../../i18n";
import type { TranslationKey } from "../../../i18n/en";
import type { AppNotificationView, NotificationSeverity } from "../../../lib/api";

const SEVERITY_STYLE: Record<
  NotificationSeverity,
  { icon: typeof Info; tone: string; container: string }
> = {
  critical: {
    icon: CircleAlert,
    tone: "text-destructive",
    container: "border-destructive/40 bg-destructive/10",
  },
  warning: {
    icon: TriangleAlert,
    tone: "text-warning",
    container: "border-warning/40 bg-warning/10",
  },
  info: { icon: Info, tone: "text-muted-foreground", container: "border-border bg-muted/40" },
};

const CENTS_PARAMS: Record<string, string> = { debtCents: "debt", limitCents: "limit" };

export function AlertNotification({
  notification,
  disabled,
  onDismiss,
}: {
  notification: AppNotificationView;
  disabled: boolean;
  onDismiss: () => void;
}) {
  const { t, money, date } = useI18n();
  const style = SEVERITY_STYLE[notification.severity];
  const Icon = style.icon;

  const vars: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(notification.params)) {
    if (name in CENTS_PARAMS) vars[CENTS_PARAMS[name] as string] = money(Number(value));
    else if (name === "date") vars.date = date(String(value));
    else vars[name] = value;
  }

  return (
    <div className={cn("flex items-start gap-2 rounded-lg border p-2.5 text-sm", style.container)}>
      <Icon className={cn("mt-0.5 shrink-0", style.tone)} aria-hidden="true" />
      <span className="sr-only">{t(`notifications.severity.${notification.severity}`)}</span>
      <p className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {t(`notifications.kind.${notification.kind}` as TranslationKey, vars)}
      </p>
      <Button
        variant="ghost"
        size="icon-xs"
        className="shrink-0"
        disabled={disabled}
        aria-label={t("notifications.dismiss")}
        onClick={onDismiss}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}
