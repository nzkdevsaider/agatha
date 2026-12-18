import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { ChatPanel } from "./agatha-chat/ChatPanel";
import { onAskAgatha } from "./agatha-chat/chat-bridge";
import { cornerClasses, popoverPlacement } from "./agatha-chat/corner";
import { useChatSession } from "./agatha-chat/useChatSession";
import { useDraggableCorner } from "./agatha-chat/useDraggableCorner";
import { AstroidIcon } from "./icons/astroid";

const DESKTOP_QUERY = "(min-width: 640px)";

function useIsDesktop() {
  const [matches, setMatches] = useState(() => window.matchMedia(DESKTOP_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(DESKTOP_QUERY);
    const onChange = () => setMatches(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return matches;
}

export function AgathaChat({ onMutated }: { onMutated: () => Promise<void> }) {
  const { t } = useI18n();
  const { state: sidebarState } = useSidebar();
  const isDesktop = useIsDesktop();
  const [open, setOpen] = useState(false);
  const session = useChatSession(onMutated);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const focusComposer = () => composerRef.current ?? true;
  const { corner, elementRef, consumeSuppressedClick, handlers } = useDraggableCorner({
    onDragStart: () => setOpen(false),
  });
  const { side, align } = popoverPlacement(corner);
  const label = t("ai.fabLabel");
  const closePanel = () => setOpen(false);
  const { setInput } = session;

  useEffect(
    () =>
      onAskAgatha((draft) => {
        setInput(draft);
        setOpen(true);
        requestAnimationFrame(() => {
          const composer = composerRef.current;
          composer?.focus();
          composer?.setSelectionRange(draft.length, draft.length);
        });
      }),
    [setInput],
  );

  return (
    <>
      <Popover
        open={open && isDesktop}
        onOpenChange={(next, details) => {
          if (details.reason === "outside-press") {
            details.cancel();
            return;
          }
          setOpen(next);
        }}
      >
        <Tooltip>
          <TooltipTrigger
            render={
              <PopoverTrigger
                ref={elementRef}
                {...handlers}
                onClick={(event) => {
                  if (consumeSuppressedClick()) event.preventBaseUIHandler();
                }}
                aria-label={label}
                aria-describedby="agatha-fab-hint"
                render={
                  <Button
                    size="lg"
                    className={cn(
                      "fixed z-40 size-11 cursor-grab touch-none rounded-full p-0 shadow-lg active:cursor-grabbing sm:w-auto sm:px-4",
                      cornerClasses(corner, sidebarState),
                    )}
                  />
                }
              />
            }
          >
            <AstroidIcon aria-hidden="true" className="size-5 sm:size-4" />
            <span className="hidden sm:inline">{label}</span>
          </TooltipTrigger>
          <TooltipContent side={align === "end" ? "left" : "right"} className="sm:hidden">
            {label}
          </TooltipContent>
        </Tooltip>
        <span id="agatha-fab-hint" className="sr-only">
          {t("ai.fabHint")}
        </span>
        <PopoverContent
          side={side}
          align={align}
          sideOffset={12}
          initialFocus={focusComposer}
          finalFocus={elementRef}
          className="h-[min(37.5rem,80vh)] max-h-(--available-height) w-[min(25rem,calc(100vw-2rem))] gap-0 overflow-hidden p-0 shadow-2xl"
        >
          <ChatPanel
            title={<PopoverTitle className="text-base">{t("ai.panelTitle")}</PopoverTitle>}
            session={session}
            composerRef={composerRef}
            onClose={closePanel}
          />
        </PopoverContent>
      </Popover>

      <Dialog open={open && !isDesktop} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          initialFocus={focusComposer}
          finalFocus={elementRef}
          className="top-0 left-0 flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:max-w-none"
        >
          <ChatPanel
            title={<DialogTitle>{t("ai.panelTitle")}</DialogTitle>}
            session={session}
            composerRef={composerRef}
            onClose={closePanel}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
