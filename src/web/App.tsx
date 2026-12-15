import {
  IconBrandTabler,
  IconChecklist,
  IconScale,
  IconTable,
  IconWorld,
} from "@tabler/icons-react";
import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { AiChatDrawer } from "./components/AiChatDrawer";
import { NotificationBell } from "./components/NotificationBell";
import { Sidebar, SidebarBody, SidebarLink } from "./components/ui/sidebar";
import { type Locale, useI18n } from "./i18n";
import { type DashboardView, api } from "./lib/api";
import { cn } from "./lib/utils";
import { CycleObligations } from "./pages/CycleObligations";
import { MissionControl } from "./pages/MissionControl";
import { RulesPage } from "./pages/RulesPage";
import { TabularLedger } from "./pages/TabularLedger";

type TabId = "mission" | "obligations" | "ledger" | "rules";

export function App() {
  const { locale, setLocale, t } = useI18n();
  const reducedMotion = useReducedMotion();
  const [sidebarOpen, setSidebarOpen] = useState(false);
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

  const links: Array<{
    id: TabId;
    label: string;
    description: string;
    href: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "mission",
      label: t("nav.mission"),
      description: t("nav.missionDesc"),
      href: "#mission",
      icon: (
        <IconBrandTabler
          className={cn(
            "h-5 w-5 shrink-0",
            tab === "mission" ? "text-sky-400" : "text-neutral-700 dark:text-neutral-200",
          )}
        />
      ),
    },
    {
      id: "obligations",
      label: t("nav.obligations"),
      description: t("nav.obligationsDesc"),
      href: "#obligations",
      icon: (
        <IconChecklist
          className={cn(
            "h-5 w-5 shrink-0",
            tab === "obligations" ? "text-sky-400" : "text-neutral-700 dark:text-neutral-200",
          )}
        />
      ),
    },
    {
      id: "ledger",
      label: t("nav.ledger"),
      description: t("nav.ledgerDesc"),
      href: "#ledger",
      icon: (
        <IconTable
          className={cn(
            "h-5 w-5 shrink-0",
            tab === "ledger" ? "text-sky-400" : "text-neutral-700 dark:text-neutral-200",
          )}
        />
      ),
    },
    {
      id: "rules",
      label: t("nav.rules"),
      description: t("nav.rulesDesc"),
      href: "#rules",
      icon: (
        <IconScale
          className={cn(
            "h-5 w-5 shrink-0",
            tab === "rules" ? "text-sky-400" : "text-neutral-700 dark:text-neutral-200",
          )}
        />
      ),
    },
  ];

  return (
    <div className="flex min-h-screen w-full flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] md:flex-row">
      <Sidebar open={sidebarOpen} setOpen={setSidebarOpen} animate={!reducedMotion}>
        <SidebarBody className="justify-between gap-10 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] md:sticky md:top-0 md:h-screen dark:bg-[var(--bg-surface)]">
          <div className="flex flex-1 flex-col overflow-x-hidden overflow-y-auto">
            <button
              type="button"
              onClick={() => setTab("mission")}
              className="relative z-20 flex items-center space-x-2 py-1 text-left text-sm font-normal"
            >
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-tl-lg rounded-tr-sm rounded-br-lg rounded-bl-sm bg-sky-500 text-xs font-bold text-slate-950">
                A
              </div>
              {(sidebarOpen || reducedMotion) && (
                <motion.span
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="whitespace-pre font-semibold text-[var(--text-primary)]"
                >
                  {t("header.title")}
                </motion.span>
              )}
            </button>

            <nav aria-label={t("nav.ariaLabel")} className="mt-8 flex flex-col gap-2">
              {links.map((link) => (
                <SidebarLink
                  key={link.id}
                  link={link}
                  title={`${link.label} — ${link.description}`}
                  aria-current={tab === link.id ? "page" : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    setTab(link.id);
                    setSidebarOpen(false);
                  }}
                  className={cn(
                    "rounded-lg px-1.5",
                    tab === link.id && "bg-sky-500/15 font-semibold text-sky-300",
                  )}
                />
              ))}
            </nav>
          </div>

          <fieldset
            aria-label={t("actions.languageAria")}
            className="flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1 text-xs"
          >
            {(sidebarOpen || reducedMotion) && (
              <IconWorld className="mx-1 h-4 w-4 shrink-0 text-[var(--text-muted)]" />
            )}
            <div
              className={cn("flex gap-0.5", sidebarOpen || reducedMotion ? "flex-1" : "flex-col")}
            >
              {(["en", "es"] as const satisfies readonly Locale[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={locale === code}
                  onClick={() => setLocale(code)}
                  className={cn(
                    "flex-1 rounded-md px-1.5 py-1 font-medium uppercase transition-colors",
                    locale === code
                      ? "bg-sky-500 text-slate-950"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                  )}
                >
                  {code}
                </button>
              ))}
            </div>
          </fieldset>
        </SidebarBody>
      </Sidebar>

      <div className="min-w-0 flex-1 pb-24">
        <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 px-6 py-3">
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
          {dashboard && (
            <NotificationBell
              badgeCount={dashboard.pendingTentativeCount}
              today={dashboard.today}
              onMutated={loadDashboard}
            />
          )}
        </div>

        <main className="mx-auto max-w-6xl px-6 py-6">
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
              {tab === "ledger" && (
                <TabularLedger dashboard={dashboard} onMutated={loadDashboard} />
              )}
              {tab === "rules" && <RulesPage onMutated={loadDashboard} />}
            </>
          )}
        </main>
      </div>

      <AiChatDrawer onMutated={loadDashboard} />
    </div>
  );
}
