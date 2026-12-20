import { AppShell } from "@/components/templates/AppShell";
import { Toaster } from "@/components/ui/toast";
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { isObligationPaid } from "../core/cycles";
import { isLocale } from "../core/locales";
import { AppSidebar } from "./components/organisms/AppSidebar";
import { CommandSearch } from "./components/organisms/CommandSearch";
import { NotificationBell } from "./components/organisms/NotificationBell";
import { SettingsDialog } from "./components/organisms/SettingsDialog";
import { AgathaChat } from "./components/organisms/agatha-chat/AgathaChat";
import { askAgatha } from "./components/organisms/agatha-chat/chat-bridge";
import { MovementDetailDialog } from "./components/organisms/ledger/MovementDetailDialog";
import { RecordDialog } from "./components/organisms/ledger/RecordDialog";
import { useI18n } from "./i18n";
import { type DashboardView, type TransactionRowView, api } from "./lib/api";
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
  const { setLocale, setPrivateMode } = useI18n();
  useEffect(() => {
    api
      .getSettings()
      .then(({ items }) => {
        const settingValue = (key: string) => items.find((item) => item.key === key)?.value;
        const locale = settingValue("general.locale");
        if (isLocale(locale)) setLocale(locale);
        setPrivateMode(settingValue("general.privateMode") === true);
      })
      .catch(() => undefined);
  }, [setLocale, setPrivateMode]);
}

const RECENT_MOVEMENTS_SHOWN = 5;

function useRecentMovements(ledgerRevision: number | undefined) {
  const [movements, setMovements] = useState<TransactionRowView[] | null>(null);
  useEffect(() => {
    if (ledgerRevision === undefined) return;
    let current = true;
    api
      .getTransactions({ sort: "recorded", limit: RECENT_MOVEMENTS_SHOWN * 2 })
      .then(({ items }) => {
        if (!current) return;
        const seenTransfers = new Set<string>();
        const oneRowPerMovement = items.filter((item) => {
          if (!item.transferGroupId) return true;
          if (seenTransfers.has(item.transferGroupId)) return false;
          seenTransfers.add(item.transferGroupId);
          return true;
        });
        setMovements(oneRowPerMovement.slice(0, RECENT_MOVEMENTS_SHOWN));
      })
      .catch(() => current && setMovements([]));
    return () => {
      current = false;
    };
  }, [ledgerRevision]);
  return movements;
}

function useAiStatus() {
  const { t } = useI18n();
  const [status, setStatus] = useState<string | null>(null);
  const reload = useCallback(() => {
    api
      .getAiConfig()
      .then((config) => {
        const provider = t(`ai.provider.${config.provider}`);
        setStatus(config.model ? `${provider} · ${config.model}` : provider);
      })
      .catch(() => setStatus(null));
  }, [t]);
  useEffect(() => reload(), [reload]);
  return [status, reload] as const;
}

export function App() {
  const { t, tc, range } = useI18n();
  const mainRef = useRef<HTMLDivElement>(null);
  const { module: activeModule, hash } = useHashRoute(() =>
    mainRef.current?.focus({ preventScroll: true }),
  );
  const [dashboard, setDashboard] = useState<DashboardView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsFocusKey, setSettingsFocusKey] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [openMovementId, setOpenMovementId] = useState<string | null>(null);
  const recentMovements = useRecentMovements(dashboard?.ledgerRevision);
  const [aiStatus, reloadAiStatus] = useAiStatus();
  const openNewMovement = useCallback(() => setRecording(true), []);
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
        <>
          {dashboard && (
            <NotificationBell
              badgeCount={dashboard.notificationCount}
              today={dashboard.today}
              onMutated={loadDashboard}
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
