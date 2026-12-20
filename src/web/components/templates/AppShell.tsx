import { AppSidebar } from "@/components/organisms/AppSidebar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useI18n } from "@/i18n";
import type { WebModule } from "@/modules/registry";
import { MotionConfig, motion } from "motion/react";
import type { ReactNode, Ref } from "react";

export interface AppShellProps {
  modules: WebModule[];
  activeId: string;
  routeTitle: string;
  headerStatus: ReactNode;
  headerActions?: ReactNode;
  error?: string | null;
  mainRef?: Ref<HTMLDivElement>;
  onSkipToContent?: () => void;
  onOpenSettings: () => void;
  overlays?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  modules,
  activeId,
  routeTitle,
  headerStatus,
  headerActions,
  error,
  mainRef,
  onSkipToContent,
  onOpenSettings,
  overlays,
  children,
}: AppShellProps) {
  const { t } = useI18n();
  return (
    <TooltipProvider>
      <MotionConfig reducedMotion="user">
        <SidebarProvider>
          <Button
            variant="outline"
            onClick={onSkipToContent}
            className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
          >
            {t("nav.skipToContent")}
          </Button>
          <AppSidebar modules={modules} activeId={activeId} onOpenSettings={onOpenSettings} />
          <SidebarInset>
            <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur">
              <SidebarTrigger aria-label={t("nav.toggleSidebar")} className="-ml-1" />
              <Separator
                orientation="vertical"
                className="mr-1 data-vertical:h-4 data-vertical:self-center"
              />
              <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                {headerStatus}
              </p>
              <div className="flex shrink-0 items-center gap-1">{headerActions}</div>
            </header>

            <div
              ref={mainRef}
              tabIndex={-1}
              aria-labelledby="route-title"
              className="mx-auto w-full max-w-6xl px-4 pt-6 pb-[calc(5rem+env(safe-area-inset-bottom))] outline-none [[data-chat-corner^=top]_&]:pt-[calc(4.5rem+env(safe-area-inset-top))] md:px-6"
            >
              <h1 id="route-title" className="sr-only">
                {routeTitle}
              </h1>
              {error && (
                <p
                  role="alert"
                  className="mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  {error}
                </p>
              )}
              <motion.div
                key={activeId}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
              >
                {children}
              </motion.div>
            </div>
          </SidebarInset>
          {overlays}
        </SidebarProvider>
      </MotionConfig>
    </TooltipProvider>
  );
}
