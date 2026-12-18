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
import { Settings } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AgathaChat } from "./components/AgathaChat";
import { NotificationBell } from "./components/NotificationBell";
import { SettingsDialog } from "./components/SettingsDialog";
import { useI18n } from "./i18n";
import { type DashboardView, api } from "./lib/api";
import { withViewTransition } from "./lib/view-transition";
import { type WebModule, findModuleByHash, webModules } from "./modules/registry";

function useHashModule(onNavigated: () => void): WebModule {
  const [module, setModule] = useState(() => findModuleByHash(window.location.hash));
  const onNavigatedRef = useRef(onNavigated);
  onNavigatedRef.current = onNavigated;
  useEffect(() => {
    const onHashChange = () => {
      const next = findModuleByHash(window.location.hash);
      void withViewTransition(() => setModule(next)).then(() => onNavigatedRef.current());
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  return module;
}

function useServerPreferences() {
  const { setLocale, setPrivateMode } = useI18n();
  useEffect(() => {
    api
      .getSettings()
      .then(({ items }) => {
        const settingValue = (key: string) => items.find((item) => item.key === key)?.value;
        const locale = settingValue("general.locale");
        if (locale === "en" || locale === "es") setLocale(locale);
        setPrivateMode(settingValue("general.privateMode") === true);
      })
      .catch(() => undefined);
  }, [setLocale, setPrivateMode]);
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
              render={(props) => <a {...props} href="#/dashboard" />}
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

export function App() {
  const { t, tc, range } = useI18n();
  const mainRef = useRef<HTMLDivElement>(null);
  const activeModule = useHashModule(() => mainRef.current?.focus({ preventScroll: true }));
  const [dashboard, setDashboard] = useState<DashboardView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const routeTitle = t(activeModule.labelKey);
  const Screen = activeModule.Screen;

  useServerPreferences();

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
          <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur [view-transition-name:app-header]">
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
              {dashboard && (
                <NotificationBell
                  badgeCount={dashboard.notificationCount}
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
            {dashboard && <Screen dashboard={dashboard} onMutated={loadDashboard} />}
          </div>
        </SidebarInset>

        <AgathaChat onMutated={loadDashboard} />
        <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        <Toaster closeLabel={t("common.close")} label={t("common.notifications")} />
      </SidebarProvider>
    </TooltipProvider>
  );
}
