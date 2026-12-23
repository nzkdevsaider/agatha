import { refreshCatalog } from "@/lib/catalog-events";
import { useCallback, useState } from "react";

export function useCreation<Saved>(token: string) {
  const [pick, setPick] = useState<{ apply: (saved: Saved) => void } | null>(null);

  const handler = useCallback(
    (change: (next: string | null) => void, created: (saved: Saved) => void) =>
      (next: string | null) => {
        if (next === token) setPick({ apply: created });
        else change(next);
      },
    [token],
  );

  async function saved(record: Saved) {
    await refreshCatalog();
    pick?.apply(record);
    setPick(null);
  }

  return { open: pick !== null, handler, saved, close: () => setPick(null) };
}
