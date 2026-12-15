import {
  CheckCircle2,
  Clock,
  CreditCard,
  Globe,
  Inbox,
  LayoutDashboard,
  ListChecks,
  Table2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AiChatDrawer } from "./components/AiChatDrawer";
import { type DockNavItem, FloatingDock } from "./components/ui/floating-dock";
import { type Locale, useI18n } from "./i18n";
import { type DashboardView, api } from "./lib/api";
import { CycleObligations } from "./pages/CycleObligations";
import { ManageSetup } from "./pages/ManageSetup";
import { MissionControl } from "./pages/MissionControl";
import { ProposalInbox } from "./pages/ProposalInbox";
import { TabularLedger } from "./pages/TabularLedger";

type TabId = "mission" | "obligations" | "ledger" | "manage" | "inbox";

export function App() {
  const { locale, setLocale, t } = useI18n();
  const [tab, setTab] = useState<TabId>("mission");
  const [dashboard, setDashboard] = useState<DashboardView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      setError(null);
      const data = await api.getDashboard();
      setDashboard(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.loadDashboard"));
    }
  }, [t]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const navItems: DockNavItem[] = [
    {
      id: "mission",
      title: t("nav.mission"),
      description: t("nav.missionDesc"),
      icon: <LayoutDashboard className="h-3.5 w-3.5" />,
      active: tab === "mission",
      onClick: () => setTab("mission"),
    },
    {
      id: "obligations",
      title: t("nav.obligations"),
      description: t("nav.obligationsDesc"),
      icon: <ListChecks className="h-3.5 w-3.5" />,
      active: tab === "obligations",
      onClick: () => setTab("obligations"),
    },
    {
      id: "ledger",
      title: t("nav.ledger"),
      description: t("nav.ledgerDesc"),
      icon: <Table2 className="h-3.5 w-3.5" />,
      active: tab === "ledger",
      onClick: () => setTab("ledger"),
    },
    {
      id: "manage",
      title: t("nav.manage"),
      description: t("nav.manageDesc"),
      icon: <CreditCard className="h-3.5 w-3.5" />,
      active: tab === "manage",
      onClick: () => setTab("manage"),
    },
    {
      id: "inbox",
      title: t("nav.proposals"),
      description: t("nav.proposalsDesc"),
      icon: <Inbox className="h-3.5 w-3.5" />,
      badge: dashboard?.pendingProposals ?? 0,
      active: tab === "inbox",
      onClick: () => setTab("inbox"),
    },
  ];

  const backupStatus = dashboard?.autoBackup;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] pb-20 text-[var(--text-primary)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="text-lg font-bold tracking-tight">{t("header.title")}</h1>
            <p className="text-xs text-[var(--text-muted)]">
              {dashboard
                ? t("header.cycleMeta", {
                    cycleId: dashboard.payCycleId,
                    startDate: dashboard.window.startDate,
                    endDate: dashboard.window.endDate,
                    revision: dashboard.ledgerRevision,
                  })
                : t("header.loading")}
            </p>
          </div>

          <nav aria-label={t("nav.ariaLabel")} className="flex items-center gap-2">
            <FloatingDock items={navItems} />

            {backupStatus && (
              <span
                title={t("backup.tooltip")}
                className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] lg:inline-flex ${
                  backupStatus.lastError
                    ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
                    : backupStatus.dirty
                      ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                      : "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                }`}
              >
                {backupStatus.dirty ? (
                  <Clock className="h-3 w-3" />
                ) : (
                  <CheckCircle2 className="h-3 w-3" />
                )}
                {backupStatus.lastError
                  ? t("backup.autoError")
                  : backupStatus.dirty
                    ? t("backup.autoPending")
                    : t("backup.autoSynced")}
              </span>
            )}

            <fieldset
              aria-label={t("actions.languageAria")}
              className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 text-xs"
            >
              <Globe className="mx-1.5 h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              {(["en", "es"] as const satisfies readonly Locale[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={locale === code}
                  onClick={() => setLocale(code)}
                  className={`rounded-md px-2 py-1 font-medium uppercase transition-colors ${
                    locale === code
                      ? "bg-sky-500 text-slate-950"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {code}
                </button>
              ))}
            </fieldset>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">
        {error && (
          <p
            role="alert"
            className="mb-4 rounded-lg bg-rose-500/15 px-3 py-2 text-sm text-rose-300"
          >
            {error}
          </p>
        )}
        {dashboard && (
          <>
            {tab === "mission" && <MissionControl dashboard={dashboard} />}
            {tab === "obligations" && (
              <CycleObligations dashboard={dashboard} onMutated={loadDashboard} />
            )}
            {tab === "ledger" && <TabularLedger dashboard={dashboard} onMutated={loadDashboard} />}
            {tab === "manage" && <ManageSetup onMutated={loadDashboard} />}
            {tab === "inbox" && <ProposalInbox onMutated={loadDashboard} />}
          </>
        )}
      </main>

      <AiChatDrawer onMutated={loadDashboard} />
    </div>
  );
}
