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
import { Toaster } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Settings, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AiChatDrawer } from "./components/AiChatDrawer";
import { NotificationBell } from "./components/NotificationBell";
import { SettingsDialog } from "./components/SettingsDialog";
import { useI18n } from "./i18n";
import { type DashboardView, api } from "./lib/api";
import { type WebModule, findModuleByHash, webModules } from "./modules/registry";

function useHashModule(): WebModule {
  const [module, setModule] = useState(() => findModuleByHash(window.location.hash));
  useEffect(() => {
    const onHashChange = () => setModule(findModuleByHash(window.location.hash));
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  return module;
}

function useServerLocale() {
  const { setLocale } = useI18n();
  useEffect(() => {
    api
      .getSettings()
      .then(({ items }) => {
        const locale = items.find((item) => item.key === "general.locale")?.value;
        if (locale === "en" || locale === "es") setLocale(locale);
      })
      .catch(() => undefined);
  }, [setLocale]);
}

function AppSidebar({
  activeId,
  onOpenSettings,
}: { activeId: string; onOpenSettings: () => void }) {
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
              render={(props) => <a {...props} href="#/mission" />}
              onClick={closeOnMobile}
            >
              <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary font-semibold text-primary-foreground">
                A
              </span>
              <span className="font-semibold">{t("header.title")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <nav aria-label={t("nav.ariaLabel")}>
              <SidebarMenu>
                {webModules.map((module) => {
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
            <SidebarMenuButton tooltip={t("settings.title")} onClick={onOpenSettings}>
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

export function App() {
  const { t, tc, range } = useI18n();
  const activeModule = useHashModule();
  const [dashboard, setDashboard] = useState<DashboardView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const mainRef = useRef<HTMLDivElement>(null);
  const routeTitle = t(activeModule.labelKey);
  const Screen = activeModule.Screen;

  useServerLocale();

  const loadDashboard = useCallback(async () => {
    try {
      setError(null);
      setDashboard(await api.getDashboard());
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.loadDashboard"));
    }
  }, [t]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  return (
    <TooltipProvider>
      <SidebarProvider>
        <Button
          variant="outline"
          onClick={() => mainRef.current?.focus()}
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
        >
          {t("nav.skipToContent")}
        </Button>
        <AppSidebar activeId={activeModule.id} onOpenSettings={() => setSettingsOpen(true)} />
        <SidebarInset>
          <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur">
            <SidebarTrigger aria-label={t("nav.toggleSidebar")} className="-ml-1" />
            <Separator
              orientation="vertical"
              className="mr-1 data-vertical:h-4 data-vertical:self-center"
            />
            <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
              {dashboard ? (
                <>
                  <span className="font-medium text-foreground">
                    {range(dashboard.window.startDate, dashboard.window.endDate)}
                  </span>{" "}
                  <span className="tabular-nums">
                    {tc("cycle.daysLeft", dashboard.summary.remainingDays)}
                  </span>
                </>
              ) : (
                t("header.loading")
              )}
            </p>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setAssistantOpen(true)}
                aria-haspopup="dialog"
              >
                <Sparkles data-icon="inline-start" aria-hidden="true" />
                <span className="hidden sm:inline">{t("ai.fabLabel")}</span>
                <span className="sr-only sm:hidden">{t("ai.fabLabel")}</span>
              </Button>
              {dashboard && (
                <NotificationBell
                  badgeCount={dashboard.pendingTentativeCount}
                  today={dashboard.today}
                  onMutated={loadDashboard}
                />
              )}
            </div>
          </header>

          <div
            ref={mainRef}
            tabIndex={-1}
            aria-labelledby="route-title"
            className="mx-auto w-full max-w-6xl px-4 py-6 outline-none md:px-6"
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
            {dashboard && <Screen dashboard={dashboard} onMutated={loadDashboard} />}
          </div>
        </SidebarInset>

        <AiChatDrawer
          open={assistantOpen}
          onClose={() => setAssistantOpen(false)}
          onMutated={loadDashboard}
        />
        <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        <Toaster closeLabel={t("common.close")} label={t("common.notifications")} />
      </SidebarProvider>
    </TooltipProvider>
  );
}
