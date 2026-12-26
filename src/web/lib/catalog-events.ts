import { useEffect, useState } from "react";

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

export function useRefreshCount() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const bump = () => setCount((value) => value + 1);
    listeners.add(bump);
    return () => {
      listeners.delete(bump);
    };
  }, []);
  return count;
}
