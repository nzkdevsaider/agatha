import { AppShell } from "@/components/templates/AppShell";
import { Toaster } from "@/components/ui/toast";
import { useCallback, useEffect, useRef, useState } from "react";
import { NotificationBell } from "./components/organisms/NotificationBell";
import { SettingsDialog } from "./components/organisms/SettingsDialog";
import { AgathaChat } from "./components/organisms/agatha-chat/AgathaChat";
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

export function App() {
  const { t, tc, range } = useI18n();
  const mainRef = useRef<HTMLDivElement>(null);
  const activeModule = useHashModule(() => mainRef.current?.focus({ preventScroll: true }));
  const [dashboard, setDashboard] = useState<DashboardView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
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
    <AppShell
      modules={webModules}
      activeId={activeModule.id}
      routeTitle={t(activeModule.labelKey)}
      headerStatus={
        dashboard ? (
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
        )
      }
      headerActions={
        dashboard && (
          <NotificationBell
            badgeCount={dashboard.notificationCount}
            today={dashboard.today}
            onMutated={loadDashboard}
          />
        )
      }
      error={error}
      mainRef={mainRef}
      onSkipToContent={() => mainRef.current?.focus()}
      onOpenSettings={() => setSettingsOpen(true)}
      overlays={
        <>
          <AgathaChat onMutated={loadDashboard} />
          <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
          <Toaster closeLabel={t("common.close")} label={t("common.notifications")} />
        </>
      }
    >
      {dashboard && <Screen dashboard={dashboard} onMutated={loadDashboard} />}
    </AppShell>
  );
}
