import { refreshCatalog } from "@/lib/catalog-events";
import { useEffect } from "react";

const RETRY_MS = 2_000;
const CLOSED = 2;

export type LiveSource = Pick<EventSource, "readyState" | "close"> & {
  addEventListener: (type: string, listener: () => void) => void;
};

type LivePage = EventTarget & { hidden: boolean };

export function connectLiveUpdates({
  open,
  refresh,
  page,
  retryMs = RETRY_MS,
}: {
  open: () => LiveSource;
  refresh: () => void;
  page: LivePage;
  retryMs?: number;
}) {
  let source: LiveSource | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const stop = () => {
    clearTimeout(retry);
    source?.close();
    source = null;
  };
  const start = () => {
    stop();
    if (page.hidden) return;
    const next = open();
    source = next;
    next.addEventListener("open", refresh);
    next.addEventListener("change", refresh);
    next.addEventListener("error", () => {
      if (next === source && next.readyState === CLOSED) retry = setTimeout(start, retryMs);
    });
  };

  page.addEventListener("visibilitychange", start);
  start();
  return () => {
    page.removeEventListener("visibilitychange", start);
    stop();
  };
}

export function useLiveUpdates() {
  useEffect(
    () =>
      connectLiveUpdates({
        open: () => new EventSource("/api/events"),
        refresh: () => void refreshCatalog().catch(() => undefined),
        page: document,
      }),
    [],
  );
}
