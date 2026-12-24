import { toast } from "@/components/ui/toast";
import { useI18n } from "@/i18n";
import { type NotificationSeverity, renderNotification } from "@/lib/notifications";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AppNotification } from "../../core/notifications";
import { api } from "../lib/api";

const POLL_MS = 15_000;
const SEPARATE_TOASTS = 3;
const TOAST_TYPES: Record<NotificationSeverity, string> = {
  info: "info",
  warning: "warning",
  critical: "error",
};

const plainText = (markdown: string) =>
  (markdown.split("\n")[0] ?? "").replaceAll("**", "").replace(/\\(.)/g, "$1");

export function useNotifications(refreshKey: unknown) {
  const i18n = useI18n();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const announced = useRef(new Set<string>());
  const mountedAt = useRef(new Date().toISOString());
  const i18nRef = useRef(i18n);
  i18nRef.current = i18n;

  const announce = useCallback((loaded: AppNotification[]) => {
    const fresh = loaded.filter(
      (item) =>
        !item.readAt &&
        (item.deliveredAt ?? "") >= mountedAt.current &&
        !announced.current.has(`${item.id}:${item.deliveredAt}`),
    );
    for (const item of fresh) announced.current.add(`${item.id}:${item.deliveredAt}`);
    const current = i18nRef.current;
    if (fresh.length > SEPARATE_TOASTS) {
      toast.add({
        title: current.t("notifications.newCount", { count: fresh.length }),
        type: "info",
      });
      return;
    }
    for (const item of fresh) {
      const rendered = renderNotification(item, current);
      toast.add({
        title: rendered.title,
        description: plainText(rendered.description),
        type: TOAST_TYPES[item.severity],
      });
    }
  }, []);

  const reload = useCallback(async () => {
    try {
      const { items: loaded } = await api.getNotifications();
      setError(null);
      setItems(loaded);
      announce(loaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : i18nRef.current.t("records.requestFailed"));
    }
  }, [announce]);

  useEffect(() => {
    void refreshKey;
    void reload();
  }, [reload, refreshKey]);

  useEffect(() => {
    const timer = window.setInterval(() => void reload(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [reload]);

  return { items, error, reload };
}
