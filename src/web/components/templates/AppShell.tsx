import { AgathaMark, AgathaWordmark } from "@/brand/AgathaLogo";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useI18n } from "@/i18n";
import type { WebModule } from "@/modules/registry";
import { Settings } from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import type { ReactNode, Ref } from "react";

function AppSidebar({
  modules,
  activeId,
  onOpenSettings,
}: { modules: WebModule[]; activeId: string; onOpenSettings: () => void }) {
  const { t } = useI18n();
  const { isMobile, setOpenMobile } = useSidebar();
  const closeOnMobile = () => isMobile && setOpenMobile(false);
  return (
    <Sidebar collapsible="icon" mobileTitle={t("nav.ariaLabel")}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              render={(props) => <a {...props} href="#/dashboard" />}
              onClick={closeOnMobile}
            >
              <AgathaWordmark className="ml-1 h-7! w-auto! group-data-[collapsible=icon]:hidden" />
              <AgathaMark className="mx-auto hidden h-5 group-data-[collapsible=icon]:block" />
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <nav aria-label={t("nav.ariaLabel")}>
              <SidebarMenu>
                {modules.map((module) => {
                  const Icon = module.icon;
                  const label = t(module.labelKey);
                  const current = activeId === module.id;
                  return (
                    <SidebarMenuItem key={module.id}>
                      <SidebarMenuButton
                        isActive={current}
                        tooltip={label}
                        render={(props) => (
                          <a
                            {...props}
                            href={`#/${module.path}`}
                            aria-current={current ? "page" : undefined}
                          />
                        )}
                        onClick={closeOnMobile}
                      >
                        <Icon aria-hidden="true" />
                        <span>{label}</span>
                      </SidebarMenuButton>
                      {module.children && (
                        <SidebarMenuSub>
                          {module.children.map((child) => {
                            const ChildIcon = child.icon;
                            const childCurrent = activeId === child.id;
                            return (
                              <SidebarMenuSubItem key={child.id}>
                                <SidebarMenuSubButton
                                  isActive={childCurrent}
                                  render={(props) => (
                                    <a
                                      {...props}
                                      href={`#/${child.path}`}
                                      aria-current={childCurrent ? "page" : undefined}
                                    />
                                  )}
                                  onClick={closeOnMobile}
                                >
                                  <ChildIcon aria-hidden="true" />
                                  <span>{t(child.labelKey)}</span>
                                </SidebarMenuSubButton>
                              </SidebarMenuSubItem>
                            );
                          })}
                        </SidebarMenuSub>
                      )}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={t("settings.title")}
              onClick={() => {
                closeOnMobile();
                onOpenSettings();
              }}
            >
              <Settings aria-hidden="true" />
              <span>{t("settings.title")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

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
