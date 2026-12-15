import { DatabaseBackup, Globe, Inbox, LayoutDashboard, ListChecks, Table2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { type Locale, useI18n } from "./i18n";
import { type DashboardView, api } from "./lib/api";
import { CycleObligations } from "./pages/CycleObligations";
import { MissionControl } from "./pages/MissionControl";
import { ProposalInbox } from "./pages/ProposalInbox";
import { TabularLedger } from "./pages/TabularLedger";

type TabId = "mission" | "obligations" | "ledger" | "inbox";

export function App() {
  const { locale, setLocale, t } = useI18n();
  const [tab, setTab] = useState<TabId>("mission");
  const [dashboard, setDashboard] = useState<DashboardView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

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

  async function handleBackup() {
    try {
      const res = await api.triggerBackup();
      setBackupNotice(t("backup.saved", { path: res.snapshotDir }));
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : t("backup.failed"));
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3">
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

          <nav aria-label={t("nav.ariaLabel")} className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "mission", label: t("nav.mission"), icon: LayoutDashboard },
                { id: "obligations", label: t("nav.obligations"), icon: ListChecks },
                { id: "ledger", label: t("nav.ledger"), icon: Table2 },
                {
                  id: "inbox",
                  label: t("nav.proposals", { count: dashboard?.pendingProposals ?? 0 }),
                  icon: Inbox,
                },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  tab === id
                    ? "bg-sky-500 text-slate-950"
                    : "bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => void handleBackup()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-muted)] hover:border-sky-400/50 hover:text-[var(--text-primary)]"
            >
              <DatabaseBackup className="h-3.5 w-3.5" />
              {t("actions.backup")}
            </button>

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
        {backupNotice && (
          <p className="mb-4 rounded-lg bg-emerald-500/15 px-3 py-2 text-xs text-emerald-300">
            {backupNotice}
          </p>
        )}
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
            {tab === "inbox" && <ProposalInbox onMutated={loadDashboard} />}
          </>
        )}
      </main>
    </div>
  );
}
