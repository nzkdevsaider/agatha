import { BookOpen, LayoutDashboard, ListChecks, SlidersHorizontal, Sparkles } from "lucide-react";
import { type ComponentType, useCallback, useEffect, useRef, useState } from "react";
import { AiChatDrawer } from "./components/AiChatDrawer";
import { NotificationBell } from "./components/NotificationBell";
import { type Locale, useI18n } from "./i18n";
import type { TranslationKey } from "./i18n/en";
import { type DashboardView, api } from "./lib/api";
import { cn } from "./lib/utils";
import { CycleObligations } from "./pages/CycleObligations";
import { MissionControl } from "./pages/MissionControl";
import { RulesPage } from "./pages/RulesPage";
import { TabularLedger } from "./pages/TabularLedger";

const ROUTES = [
  { id: "mission", label: "nav.mission", icon: LayoutDashboard },
  { id: "obligations", label: "nav.obligations", icon: ListChecks },
  { id: "ledger", label: "nav.ledger", icon: BookOpen },
  { id: "rules", label: "nav.rules", icon: SlidersHorizontal },
] as const satisfies ReadonlyArray<{
  id: string;
  label: TranslationKey;
  icon: ComponentType<{ className?: string }>;
}>;

type RouteId = (typeof ROUTES)[number]["id"];

function routeFromHash(hash: string): RouteId {
  const id = hash.replace(/^#\/?/, "");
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

function LanguageSwitch() {
  const { locale, setLocale, t } = useI18n();
  return (
    <fieldset className="flex gap-1 rounded-lg border border-line p-1 text-xs">
      <legend className="sr-only">{t("actions.languageAria")}</legend>
      {(["en", "es"] as const satisfies readonly Locale[]).map((code) => (
        <button
          key={code}
          type="button"
          aria-pressed={locale === code}
          lang={code}
          onClick={() => setLocale(code)}
          className={cn(
            "flex-1 rounded-md px-2 py-1 font-medium uppercase",
            locale === code ? "bg-elevated text-fg" : "text-muted hover:text-fg",
          )}
        >
          {code}
        </button>
      ))}
    </fieldset>
  );
}

export function App() {
  const { t, tc, range } = useI18n();
  const route = useHashRoute();
  const [dashboard, setDashboard] = useState<DashboardView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const currentRoute = ROUTES.find((routeDef) => routeDef.id === route) ?? ROUTES[0];
  const routeTitle = t(currentRoute.label);

  useEffect(() => {
    document.title = `${routeTitle} · ${t("app.documentTitle")}`;
  }, [routeTitle, t]);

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

  const navLink = (routeDef: (typeof ROUTES)[number], variant: "side" | "tab") => {
    const Icon = routeDef.icon;
    const current = route === routeDef.id;
    return (
      <a
        key={routeDef.id}
        href={`#/${routeDef.id}`}
        aria-current={current ? "page" : undefined}
        className={cn(
          variant === "side"
            ? "flex items-center gap-3 rounded-lg px-3 py-2 text-sm"
            : "flex flex-1 flex-col items-center gap-0.5 py-2 text-xs",
          current ? "bg-elevated font-medium text-fg" : "text-muted hover:text-fg",
        )}
      >
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span className="truncate">{t(routeDef.label)}</span>
      </a>
    );
  };

  return (
    <div className="min-h-dvh bg-canvas text-fg md:flex">
      <button
        type="button"
        onClick={() => mainRef.current?.focus()}
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2"
      >
        {t("nav.skipToContent")}
      </button>
      <aside className="hidden w-56 shrink-0 flex-col justify-between border-r border-line bg-surface p-3 md:sticky md:top-0 md:flex md:h-dvh">
        <div>
          <a href="#/mission" className="mb-6 flex items-center gap-2 px-3 py-2 font-semibold">
            {t("header.title")}
          </a>
          <nav aria-label={t("nav.ariaLabel")} className="flex flex-col gap-1">
            {ROUTES.map((routeDef) => navLink(routeDef, "side"))}
          </nav>
        </div>
        <LanguageSwitch />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-canvas/85 px-4 py-3 backdrop-blur md:px-6">
          <p className="min-w-0 truncate text-sm text-muted">
            {dashboard ? (
              <>
                <span className="font-medium text-fg">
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
            <button
              type="button"
              onClick={() => setAssistantOpen(true)}
              aria-haspopup="dialog"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-muted hover:bg-elevated hover:text-fg"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t("ai.fabLabel")}</span>
              <span className="sr-only sm:hidden">{t("ai.fabLabel")}</span>
            </button>
            {dashboard && (
              <NotificationBell
                badgeCount={dashboard.pendingTentativeCount}
                today={dashboard.today}
                onMutated={loadDashboard}
              />
            )}
          </div>
        </header>

        <main
          ref={mainRef}
          tabIndex={-1}
          aria-labelledby="route-title"
          className="mx-auto w-full max-w-6xl px-4 py-6 outline-none md:px-6"
        >
          <h1 id="route-title" className="sr-only">
            {routeTitle}
          </h1>
          {error && (
            <p role="alert" className="mb-4 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          {dashboard && (
            <>
              {route === "mission" && <MissionControl dashboard={dashboard} />}
              {route === "obligations" && (
                <CycleObligations dashboard={dashboard} onMutated={loadDashboard} />
              )}
              {route === "ledger" && (
                <TabularLedger dashboard={dashboard} onMutated={loadDashboard} />
              )}
              {route === "rules" && <RulesPage onMutated={loadDashboard} />}
            </>
          )}
          <div className="mt-10 md:hidden">
            <LanguageSwitch />
          </div>
        </main>
      </div>

      <nav
        aria-label={t("nav.ariaLabel")}
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        {ROUTES.map((routeDef) => navLink(routeDef, "tab"))}
      </nav>

      <AiChatDrawer
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        onMutated={loadDashboard}
      />
    </div>
  );
}
