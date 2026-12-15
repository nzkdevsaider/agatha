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
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  BookOpen,
  CreditCard,
  LayoutDashboard,
  ListChecks,
  Repeat,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { type ComponentType, useCallback, useEffect, useRef, useState } from "react";
import { AiChatDrawer } from "./components/AiChatDrawer";
import { NotificationBell } from "./components/NotificationBell";
import { type Locale, useI18n } from "./i18n";
import type { TranslationKey } from "./i18n/en";
import { type DashboardView, api } from "./lib/api";
import { CycleObligations } from "./pages/CycleObligations";
import { MissionControl } from "./pages/MissionControl";
import { RulesPage } from "./pages/RulesPage";
import { TabularLedger } from "./pages/TabularLedger";
import { CardsPage } from "./pages/cards/CardsPage";
import { SubscriptionsPage } from "./pages/subscriptions/SubscriptionsPage";

const ROUTES = [
  { id: "mission", label: "nav.mission", icon: LayoutDashboard },
  { id: "obligations", label: "nav.obligations", icon: ListChecks },
  { id: "cards", label: "nav.cards", icon: CreditCard },
  { id: "subscriptions", label: "nav.subscriptions", icon: Repeat },
  { id: "ledger", label: "nav.ledger", icon: BookOpen },
  { id: "rules", label: "nav.rules", icon: SlidersHorizontal },
] as const satisfies ReadonlyArray<{
  id: string;
  label: TranslationKey;
  icon: ComponentType<{ className?: string }>;
}>;

type RouteId = (typeof ROUTES)[number]["id"];

function routeFromHash(hash: string): RouteId {
  const id = hash.replace(/^#\/?/, "").split("?")[0];
  return ROUTES.find((route) => route.id === id)?.id ?? "mission";
}

function useHashRoute(): RouteId {
  const [route, setRoute] = useState(() => routeFromHash(window.location.hash));
  useEffect(() => {
    const onHashChange = () => setRoute(routeFromHash(window.location.hash));
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  return route;
}

const LOCALES = ["en", "es"] as const satisfies readonly Locale[];

function LanguageSwitch() {
  const { locale, setLocale, t } = useI18n();
  return (
    <ToggleGroup
      aria-label={t("actions.languageAria")}
      variant="outline"
      size="sm"
      value={[locale]}
      onValueChange={(values) => {
        const next = values.find((value): value is Locale => value !== locale);
        if (next) setLocale(next);
      }}
      className="group-data-[collapsible=icon]:hidden"
    >
      {LOCALES.map((code) => (
        <ToggleGroupItem key={code} value={code} lang={code} className="uppercase">
          {code}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

function AppSidebar({ route }: { route: RouteId }) {
  const { t } = useI18n();
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <Sidebar collapsible="icon" mobileTitle={t("nav.ariaLabel")}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              render={(props) => <a {...props} href="#/mission" />}
              onClick={() => isMobile && setOpenMobile(false)}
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
                {ROUTES.map((routeDef) => {
                  const Icon = routeDef.icon;
                  const label = t(routeDef.label);
                  const current = route === routeDef.id;
                  return (
                    <SidebarMenuItem key={routeDef.id}>
                      <SidebarMenuButton
                        isActive={current}
                        tooltip={label}
                        render={(props) => (
                          <a
                            {...props}
                            href={`#/${routeDef.id}`}
                            aria-current={current ? "page" : undefined}
                          />
                        )}
                        onClick={() => isMobile && setOpenMobile(false)}
                      >
                        <Icon aria-hidden="true" />
                        <span>{label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <LanguageSwitch />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

export function App() {
  const { t, tc, range } = useI18n();
  const route = useHashRoute();
  const [dashboard, setDashboard] = useState<DashboardView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const mainRef = useRef<HTMLDivElement>(null);
  const currentRoute = ROUTES.find((routeDef) => routeDef.id === route) ?? ROUTES[0];
  const routeTitle = t(currentRoute.label);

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
        <AppSidebar route={route} />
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
            {dashboard && (
              <>
                {route === "mission" && <MissionControl dashboard={dashboard} />}
                {route === "obligations" && (
                  <CycleObligations dashboard={dashboard} onMutated={loadDashboard} />
                )}
                {route === "cards" && <CardsPage dashboard={dashboard} onMutated={loadDashboard} />}
                {route === "subscriptions" && <SubscriptionsPage onMutated={loadDashboard} />}
                {route === "ledger" && (
                  <TabularLedger dashboard={dashboard} onMutated={loadDashboard} />
                )}
                {route === "rules" && <RulesPage onMutated={loadDashboard} />}
              </>
            )}
          </div>
        </SidebarInset>

        <AiChatDrawer
          open={assistantOpen}
          onClose={() => setAssistantOpen(false)}
          onMutated={loadDashboard}
        />
        <Toaster closeLabel={t("common.close")} label={t("common.notifications")} />
      </SidebarProvider>
    </TooltipProvider>
  );
}
