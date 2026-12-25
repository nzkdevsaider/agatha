import { type MorphOrigin, OPEN_MS, animateDialog, takeOrigin } from "@/lib/dialog-morph";
import * as React from "react";

export const DialogOpenContext = React.createContext<boolean | undefined>(undefined);

export function MorphPopup({
  open,
  ref,
  children,
  onClickCapture,
  ...props
}: React.ComponentProps<"div"> & { open: boolean }) {
  const popupRef = React.useRef<HTMLDivElement | null>(null);
  const origin = React.useRef<MorphOrigin | null>(null);
  const animations = React.useRef<Animation[]>([]);
  const openChildren = React.useRef(children);
  const openedAt = React.useRef(0);
  const requestedOpen = React.useContext(DialogOpenContext) ?? open;
  if (requestedOpen) openChildren.current = children;

  const setRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      popupRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );

  const showAnchor = React.useCallback(() => {
    origin.current?.anchor?.style.removeProperty("opacity");
  }, []);

  React.useLayoutEffect(() => {
    const popup = popupRef.current;
    if (!popup) return;
    if (open) {
      origin.current ??= takeOrigin();
      openedAt.current = performance.now();
    }
    animations.current = animateDialog(popup, open, origin.current, animations.current);
    if (open) {
      origin.current?.anchor?.style.setProperty("opacity", "0");
    } else {
      const morph = animations.current[0];
      if (morph) morph.finished.then(showAnchor, () => {});
      else showAnchor();
    }
  }, [open, showAnchor]);

  React.useLayoutEffect(() => showAnchor, [showAnchor]);

  const ignoreDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.detail > 1 && performance.now() - openedAt.current < OPEN_MS) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onClickCapture?.(event);
  };

  return (
    <div {...props} ref={setRef} inert={!requestedOpen} onClickCapture={ignoreDoubleClick}>
      {requestedOpen ? children : openChildren.current}
    </div>
  );
}
