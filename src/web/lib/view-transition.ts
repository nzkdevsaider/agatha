import { flushSync } from "react-dom";

interface ViewTransitionDocument {
  startViewTransition?: (update: () => void) => { finished: Promise<unknown> };
}

interface ViewTransitionEnv {
  doc?: ViewTransitionDocument;
  reducedMotion?: boolean;
}

export function withViewTransition(
  update: () => void,
  {
    doc = document,
    reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  }: ViewTransitionEnv = {},
): Promise<unknown> {
  if (!doc.startViewTransition || reducedMotion) {
    flushSync(update);
    return Promise.resolve();
  }
  return doc.startViewTransition(() => flushSync(update)).finished.catch(() => undefined);
}
