import { cn } from "@/lib/utils";
import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { useI18n } from "../../i18n";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
  actions?: ReactNode;
  busy?: boolean;
}

const supportsClosedBy =
  typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype;

export function Dialog({
  open,
  onClose,
  title,
  children,
  className,
  actions,
  busy = false,
}: DialogProps) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      onClick={(event) => {
        if (busy || supportsClosedBy || event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const insideContent =
          rect.top <= event.clientY &&
          event.clientY <= rect.bottom &&
          rect.left <= event.clientX &&
          event.clientX <= rect.right;
        if (!insideContent) event.currentTarget.close();
      }}
      {...({ closedby: busy ? "none" : "any" } as Record<string, string>)}
      className={cn(
        "m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-line p-0 shadow-xl",
        className,
      )}
    >
      {open && (
        <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
            <h1
              id={titleId}
              className="min-w-0 flex-1 text-base font-semibold text-balance break-words"
            >
              {title}
            </h1>
            <div className="flex shrink-0 items-center gap-1">
              {actions}
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                aria-label={t("common.close")}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-elevated hover:text-fg"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </div>
      )}
    </dialog>
  );
}
