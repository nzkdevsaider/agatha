import { useCatalogRefresh } from "@/lib/catalog-events";
import { useCallback, useEffect, useMemo, useState } from "react";

export function createLatestLoader<T>(
  onData: (data: T) => void,
  onError: (error: unknown) => void,
) {
  let latest = 0;
  return async (fetcher: () => Promise<T>) => {
    latest += 1;
    const request = latest;
    try {
      const data = await fetcher();
      if (request === latest) onData(data);
    } catch (error) {
      if (request === latest) onError(error);
    }
  };
}

export function useResource<T>(fetcher: () => Promise<T>, fallbackMessage: string) {
  const [data, setData] = useState<T | null>(null);
  const [failure, setFailure] = useState<{ cause: unknown } | null>(null);
  const load = useMemo(
    () =>
      createLatestLoader<T>(
        (next) => {
          setData(() => next);
          setFailure(null);
        },
        (cause) => setFailure({ cause }),
      ),
    [],
  );
  const reload = useCallback(() => load(fetcher), [load, fetcher]);

  useEffect(() => {
    void reload();
  }, [reload]);
  useCatalogRefresh(reload);

  const error = failure
    ? failure.cause instanceof Error
      ? failure.cause.message
      : fallbackMessage
    : null;
  return { data, error, reload };
}
