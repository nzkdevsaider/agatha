import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../../i18n";
import { AstroidIcon } from "../../icons/astroid";
import { ChatPanel } from "./ChatPanel";
import { onAskAgatha } from "./chat-bridge";
import { cornerClasses, popoverPlacement } from "./corner";
import { useChatSession } from "./useChatSession";
import { useDraggableCorner } from "./useDraggableCorner";

const DESKTOP_QUERY = "(min-width: 640px)";
const EXPANDED_KEY = "agatha.chatExpanded";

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
  const [expanded, setExpanded] = useState(() => localStorage.getItem(EXPANDED_KEY) === "true");
  const session = useChatSession(onMutated);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const focusComposer = () => composerRef.current ?? true;
  const { corner, elementRef, consumeSuppressedClick, handlers } = useDraggableCorner({
    onDragStart: () => setOpen(false),
  });
  const { side, align } = popoverPlacement(corner);
  const label = t("ai.fabLabel");
  const closePanel = () => setOpen(false);
  const toggleExpanded = () => {
    localStorage.setItem(EXPANDED_KEY, String(!expanded));
    setExpanded(!expanded);
  };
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
                      "fixed z-40 size-11 md:h-11 cursor-grab touch-none rounded-full p-0 shadow-lg active:cursor-grabbing sm:w-auto sm:px-4",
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
          className={cn(
            "max-h-(--available-height) gap-0 overflow-hidden p-0 shadow-2xl",
            expanded
              ? "h-[85vh] w-[min(40rem,calc(100vw-2rem))]"
              : "h-[min(37.5rem,80vh)] w-[min(25rem,calc(100vw-2rem))]",
          )}
        >
          <ChatPanel
            title={<PopoverTitle className="text-base">{t("ai.panelTitle")}</PopoverTitle>}
            session={session}
            composerRef={composerRef}
            onClose={closePanel}
            expanded={expanded}
            onToggleExpanded={toggleExpanded}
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
