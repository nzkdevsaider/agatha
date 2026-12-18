const ASK_AGATHA_EVENT = "agatha:ask";

export function askAgatha(draft: string) {
  window.dispatchEvent(new CustomEvent<string>(ASK_AGATHA_EVENT, { detail: draft }));
}

export function onAskAgatha(listener: (draft: string) => void) {
  const handler = (event: Event) => listener((event as CustomEvent<string>).detail);
  window.addEventListener(ASK_AGATHA_EVENT, handler);
  return () => window.removeEventListener(ASK_AGATHA_EVENT, handler);
}
