import { useEffect } from "react";

const listeners = new Set<() => unknown>();

export async function refreshCatalog() {
  await Promise.all([...listeners].map((listener) => listener()));
}

export function useCatalogRefresh(reload: () => unknown) {
  useEffect(() => {
    listeners.add(reload);
    return () => {
      listeners.delete(reload);
    };
  }, [reload]);
}
