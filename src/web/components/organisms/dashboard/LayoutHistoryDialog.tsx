import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { History } from "lucide-react";
import { useState } from "react";
import type { DashboardWidget } from "../../../../core/dashboard";
import { useI18n } from "../../../i18n";
import type { TranslationKey } from "../../../i18n/en";
import { type LayoutHistoryView, type LayoutVersionView, api } from "../../../lib/api";
import { LOCALE_TAGS } from "../../../lib/utils";

export const SECTION_TITLE_KEYS: Record<"balances" | "leaks" | "forecast", TranslationKey> = {
  balances: "dashboard.balancesTitle",
  leaks: "dashboard.leaksTitle",
  forecast: "dashboard.forecastTitle",
};

function useWidgetLabel() {
  const { t } = useI18n();
  return (widget: DashboardWidget) => {
    if (widget.kind === "custom") return widget.title;
    if (widget.title) return widget.title;
    if (widget.kind === "metric") return t(`dashboard.metric.${widget.metric}` as TranslationKey);
    if (widget.kind === "section") return t(SECTION_TITLE_KEYS[widget.section]);
    return t(`dashboard.dataset.${widget.dataset}` as TranslationKey);
  };
}

export function LayoutHistoryDialog({ onRestored }: { onRestored: () => Promise<void> }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<LayoutHistoryView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  async function load() {
    setHistory(null);
    setError(null);
    try {
      setHistory(await api.getDashboardLayoutHistory());
    } catch (err) {
      setError(err instanceof Error ? err.message : t("records.requestFailed"));
    }
  }

  async function restore(key: string, action: () => Promise<unknown>) {
    setPendingKey(key);
    try {
      await action();
      await onRestored();
      toast.add({ title: t("dashboard.history.restored"), type: "success" });
      setOpen(false);
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : t("records.requestFailed"),
        type: "error",
      });
    } finally {
      setPendingKey(null);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) void load();
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <History data-icon="inline-start" aria-hidden="true" />
        {t("dashboard.history.open")}
      </DialogTrigger>
      <DialogContent
        closeLabel={t("common.close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>{t("dashboard.history.title")}</DialogTitle>
          <DialogDescription>{t("dashboard.history.description")}</DialogDescription>
        </DialogHeader>
        {error && <p className="text-danger text-sm">{error}</p>}
        {!history && !error && (
          <p className="flex items-center gap-2 text-muted-foreground text-sm">
            <Spinner aria-hidden="true" />
            {t("dashboard.history.loading")}
          </p>
        )}
        {history && (
          <ol className="flex flex-col divide-y">
            <VersionRow version={history.current} current />
            {history.items.map((version, index) => {
              const key = `version-${index}`;
              return (
                <VersionRow
                  key={key}
                  version={version}
                  pending={pendingKey === key}
                  disabled={pendingKey !== null}
                  onRestore={() => void restore(key, () => api.restoreDashboardLayout(index))}
                />
              );
            })}
            {history.items.length === 0 && (
              <li className="py-3 text-muted-foreground text-sm">{t("dashboard.history.empty")}</li>
            )}
          </ol>
        )}
        <DialogFooter>
          {history && history.current.source !== "default" && (
            <Button
              variant="ghost"
              disabled={pendingKey !== null}
              onClick={() => void restore("default", api.resetDashboardLayout)}
            >
              {pendingKey === "default" && <Spinner data-icon="inline-start" aria-hidden="true" />}
              {t("dashboard.history.restoreDefault")}
            </Button>
          )}
          <DialogClose render={<Button variant="outline" />}>{t("common.close")}</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function VersionRow({
  version,
  current = false,
  pending = false,
  disabled = false,
  onRestore,
}: {
  version: LayoutVersionView;
  current?: boolean;
  pending?: boolean;
  disabled?: boolean;
  onRestore?: () => void;
}) {
  const { t, locale } = useI18n();
  const widgetLabel = useWidgetLabel();
  const when = version.savedAt
    ? new Intl.DateTimeFormat(LOCALE_TAGS[locale], {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(version.savedAt))
    : t("dashboard.history.initial");
  return (
    <li className="flex items-start justify-between gap-3 py-3">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium tabular-nums">{when}</span>
          <Badge variant="secondary">
            {t(`dashboard.history.source.${version.source}` as TranslationKey)}
          </Badge>
          {current && <Badge variant="outline">{t("dashboard.history.current")}</Badge>}
        </p>
        <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
          {version.layout.widgets.map(widgetLabel).join(" · ")}
        </p>
      </div>
      {!current && onRestore && (
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          disabled={disabled}
          aria-label={t("dashboard.history.restoreLabel", { version: when })}
          onClick={onRestore}
        >
          {pending && <Spinner data-icon="inline-start" aria-hidden="true" />}
          {t("dashboard.history.restore")}
        </Button>
      )}
    </li>
  );
}
