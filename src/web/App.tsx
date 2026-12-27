import { LedgerHistoryDialog } from "@/components/organisms/LedgerHistoryDialog";
import { AppShell } from "@/components/templates/AppShell";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/toast";
import { useLiveUpdates } from "@/hooks/use-live-updates";
import { createLatestLoader } from "@/hooks/use-resource";
import { useCatalogRefresh } from "@/lib/catalog-events";
import { Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { CURRENCY_KEY, resolveCurrency } from "../core/currency";
import { isObligationPaid } from "../core/cycles";
import { isLocale } from "../core/locales";
import { isTheme } from "../core/themes";
import { CycleStatus } from "./components/molecules/CycleStatus";
import { AppSidebar } from "./components/organisms/AppSidebar";
import { CommandSearch } from "./components/organisms/CommandSearch";
import { HeaderOverflowMenu } from "./components/organisms/HeaderOverflowMenu";
import { NotificationCenter } from "./components/organisms/NotificationCenter";
import { SettingsDialog } from "./components/organisms/SettingsDialog";
import { AgathaChat } from "./components/organisms/agatha-chat/AgathaChat";
import { askAgatha } from "./components/organisms/agatha-chat/chat-bridge";
import { MovementDetailDialog } from "./components/organisms/ledger/MovementDetailDialog";
import { RecordDialog } from "./components/organisms/ledger/RecordDialog";
import { Onboarding } from "./components/organisms/onboarding/Onboarding";
import { ONBOARDING_KEY } from "./components/organisms/onboarding/steps";
import { useI18n } from "./i18n";
import { type DashboardView, type TransactionRowView, api } from "./lib/api";
import { applyTheme } from "./lib/theme";
import { type WebModule, findModuleByHash, webModules } from "./modules/registry";

function useHashRoute(onNavigated: () => void): { module: WebModule; hash: string } {
  const [hash, setHash] = useState(() => window.location.hash);
  const onNavigatedRef = useRef(onNavigated);
  onNavigatedRef.current = onNavigated;
  useEffect(() => {
    const onHashChange = () => {
      flushSync(() => setHash(window.location.hash));
      onNavigatedRef.current();
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  return { module: findModuleByHash(hash), hash };
}

function useServerPreferences() {
  const { setLocale, setPrivateMode, setCurrency } = useI18n();
  const apply = useCallback(() => {
    api
      .getSettings()
      .then(({ items }) => {
        const settingValue = (key: string) => items.find((item) => item.key === key)?.value;
        const locale = settingValue("general.locale");
        if (isLocale(locale)) setLocale(locale);
        setPrivateMode(settingValue("general.privateMode") === true);
        setCurrency(resolveCurrency(settingValue(CURRENCY_KEY)));
        const theme = settingValue("general.theme");
        if (isTheme(theme)) applyTheme(theme);
      })
      .catch(() => undefined);
  }, [setLocale, setPrivateMode, setCurrency]);
  useEffect(() => apply(), [apply]);
  useCatalogRefresh(
    useCallback(() => {
      if (window.localStorage.getItem(ONBOARDING_KEY) === null) apply();
    }, [apply]),
  );
}

const RECENT_MOVEMENTS_SHOWN = 5;
const TRANSACTIONS_PAGE_SIZE = 50;

function oneRowPerMovement(items: TransactionRowView[]): TransactionRowView[] {
  const seenTransfers = new Set<string>();
  return items.filter((item) => {
    if (!item.transferGroupId) return true;
    if (seenTransfers.has(item.transferGroupId)) return false;
    seenTransfers.add(item.transferGroupId);
    return true;
  });
}

function useRecentMovements(dashboard: DashboardView | null) {
  const [movements, setMovements] = useState<TransactionRowView[] | null>(null);
  useEffect(() => {
    if (!dashboard) return;
    let current = true;
    api
      .getTransactions({ sort: "recorded", limit: RECENT_MOVEMENTS_SHOWN * 2 })
      .then(({ items }) => {
        if (current) setMovements(oneRowPerMovement(items).slice(0, RECENT_MOVEMENTS_SHOWN));
      })
      .catch(() => current && setMovements((previous) => previous ?? []));
    return () => {
      current = false;
    };
  }, [dashboard]);
  return movements;
}

async function fetchCycleTransactions(payCycleId: string): Promise<TransactionRowView[]> {
  const items: TransactionRowView[] = [];
  for (;;) {
    const page = await api.getTransactions({
      payCycleId,
      limit: TRANSACTIONS_PAGE_SIZE,
      offset: items.length,
    });
    items.push(...page.items);
    if (page.items.length === 0 || items.length >= page.total) return items;
  }
}

function useCycleMovementCounts(dashboard: DashboardView | null) {
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (!dashboard) return;
    let current = true;
    fetchCycleTransactions(dashboard.window.payCycleId)
      .then((items) => {
        if (!current) return;
        const byDay: Record<string, number> = {};
        for (const item of oneRowPerMovement(items)) {
          byDay[item.occurredOn] = (byDay[item.occurredOn] ?? 0) + 1;
        }
        setCounts(byDay);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [dashboard]);
  return counts;
}

function useAiStatus() {
  const { t } = useI18n();
  const [status, setStatus] = useState<string | null>(null);
  const reload = useCallback(() => {
    api
      .getAiConfig()
      .then((config) => {
        const provider = t(`ai.provider.${config.provider}`);
        setStatus(config.model ? `${provider}, ${config.model}` : provider);
      })
      .catch(() => undefined);
  }, [t]);
  useEffect(() => reload(), [reload]);
  useCatalogRefresh(reload);
  return [status, reload] as const;
}

export function App() {
  const { t } = useI18n();
  const mainRef = useRef<HTMLDivElement>(null);
  const { module: activeModule, hash } = useHashRoute(() =>
    mainRef.current?.focus({ preventScroll: true }),
  );
  const [dashboard, setDashboard] = useState<DashboardView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsFocusKey, setSettingsFocusKey] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [openMovementId, setOpenMovementId] = useState<string | null>(null);
  const recentMovements = useRecentMovements(dashboard);
  const movementCounts = useCycleMovementCounts(dashboard);
  const [aiStatus, reloadAiStatus] = useAiStatus();
  const openNewMovement = useCallback(() => setRecording(true), []);
  const Screen = activeModule.Screen;

  useServerPreferences();
  useLiveUpdates();

  const loadLatest = useMemo(
    () =>
      createLatestLoader<DashboardView>(
        (next) => {
          setDashboard(next);
          setError(null);
        },
        (err) => setError(err instanceof Error ? err.message : t("errors.loadDashboard")),
      ),
    [t],
  );
  const loadDashboard = useCallback(() => loadLatest(api.getDashboard), [loadLatest]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);
  useCatalogRefresh(loadDashboard);

  const onboarding =
    dashboard &&
    (dashboard.accounts.length === 0 || window.localStorage.getItem(ONBOARDING_KEY) !== null);
  if (onboarding) {
    return (
      <>
        <Onboarding
          onDone={async () => {
            window.location.hash = "";
            await loadDashboard();
          }}
        />
        <Toaster closeLabel={t("common.close")} label={t("common.notifications")} />
      </>
    );
  }

  return (
    <AppShell
      sidebar={
        <AppSidebar
          modules={webModules}
          activeId={activeModule.id}
          badges={{
            obligations: dashboard?.obligations.filter((ob) => !isObligationPaid(ob)).length,
          }}
          recentMovements={recentMovements}
          aiStatus={aiStatus}
          onNewMovement={openNewMovement}
          onOpenMovement={setOpenMovementId}
          onOpenChat={() => askAgatha("")}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      }
      activeId={activeModule.id}
      routeTitle={t(activeModule.labelKey)}
      headerStatus={
        dashboard ? (
          <CycleStatus
            payCycleId={dashboard.window.payCycleId}
            startDate={dashboard.window.startDate}
            totalDays={dashboard.window.totalDays}
            remainingDays={dashboard.summary.remainingDays}
            obligations={dashboard.obligations}
            movementCounts={movementCounts}
          />
        ) : (
          t("header.loading")
        )
      }
      headerActions={
        <>
          <Button
            size="icon"
            className="md:hidden"
            aria-label={t("sidebar.newMovement")}
            title={t("sidebar.newMovement")}
            onClick={openNewMovement}
          >
            <Plus aria-hidden="true" />
          </Button>
          <LedgerHistoryDialog onChanged={() => window.location.reload()} />
          {dashboard && (
            <NotificationCenter
              refreshKey={dashboard}
              today={dashboard.today}
              onMutated={loadDashboard}
              onUnreadChange={setUnreadNotifications}
            />
          )}
          <CommandSearch
            modules={webModules}
            onOpenMovement={setOpenMovementId}
            onOpenSetting={(key) => {
              setSettingsFocusKey(key);
              setSettingsOpen(true);
            }}
          />
          <HeaderOverflowMenu unread={unreadNotifications} />
        </>
      }
      error={error}
      mainRef={mainRef}
      onSkipToContent={() => mainRef.current?.focus()}
      overlays={
        <>
          <AgathaChat onMutated={loadDashboard} />
          {dashboard && (
            <RecordDialog
              open={recording}
              accounts={dashboard.accounts}
              today={dashboard.today}
              onClose={() => setRecording(false)}
              onRecorded={async () => {
                setRecording(false);
                await loadDashboard();
              }}
            />
          )}
          <MovementDetailDialog
            transactionId={openMovementId}
            accounts={dashboard?.accounts ?? []}
            onClose={() => setOpenMovementId(null)}
          />
          <SettingsDialog
            open={settingsOpen}
            focusKey={settingsFocusKey}
            onClose={() => {
              setSettingsOpen(false);
              setSettingsFocusKey(null);
              reloadAiStatus();
            }}
          />
          <Toaster closeLabel={t("common.close")} label={t("common.notifications")} />
        </>
      }
    >
      {dashboard && <Screen key={hash} dashboard={dashboard} onMutated={loadDashboard} />}
    </AppShell>
  );
}
