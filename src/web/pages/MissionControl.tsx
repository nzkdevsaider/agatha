import { AlertTriangle, Calendar, Info, ShieldAlert, TrendingDown, Wallet } from "lucide-react";
import { useState } from "react";
import { BentoGrid } from "../components/ui/bento-grid";
import { SpotlightCard } from "../components/ui/spotlight-card";
import { useI18n } from "../i18n";
import type { TranslationKey } from "../i18n/en";
import type { DashboardView } from "../lib/api";
import { formatMoney } from "../lib/utils";

const LEAK_KEY_MAP: Record<string, TranslationKey> = {
  FREE_CASH_OVERSPENT: "leak.FREE_CASH_OVERSPENT",
  STATEMENT_VARIANCE: "leak.STATEMENT_VARIANCE",
  BILL_CREEP: "leak.BILL_CREEP",
  MISSING_RECEIPT: "leak.MISSING_RECEIPT",
};

const LEAK_TITLE_MAP: Record<string, TranslationKey> = {
  FREE_CASH_OVERSPENT: "leakTitle.FREE_CASH_OVERSPENT",
  STATEMENT_VARIANCE: "leakTitle.STATEMENT_VARIANCE",
  BILL_CREEP: "leakTitle.BILL_CREEP",
  MISSING_RECEIPT: "leakTitle.MISSING_RECEIPT",
};

function StatInfoTooltip({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        aria-label={label}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:text-sky-300 focus:text-sky-300 focus:outline-none"
      >
        <Info className="h-3.5 w-3.5" />
      </button>
      {open && (
        <span
          role="tooltip"
          className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 w-64 -translate-x-1/2 rounded-lg border border-[var(--border-strong)] bg-slate-950/95 px-3 py-2 text-left text-[11px] leading-relaxed font-normal text-slate-200 shadow-xl backdrop-blur"
        >
          {text}
        </span>
      )}
    </span>
  );
}

export function MissionControl({ dashboard }: { dashboard: DashboardView }) {
  const { t } = useI18n();
  const { summary, accounts, creditCard, carryover, leaks, forecast } = dashboard;
  const checking = accounts.find((a) => a.type === "Checking");
  const savings = accounts.find((a) => a.type === "Savings");

  return (
    <div className="space-y-6">
      {creditCard?.cycle.settlementWarningActive && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold">
              {t("mission.collisionTitle", { dueDate: creditCard.cycle.nextPaymentDueDate })}
            </p>
            <p className="text-amber-200/80">
              {t("mission.collisionDesc", {
                dueDate: creditCard.cycle.nextPaymentDueDate,
                days: creditCard.cycle.daysUntilDue,
                closeDate: creditCard.cycle.currentStatementClose,
              })}
            </p>
          </div>
        </div>
      )}

      {carryover && (
        <SpotlightCard accent="warning">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-wider text-amber-300">
                {t("mission.quarantineTitle", { cycleId: carryover.payCycleId })}
              </p>
              <p className="mt-1 text-lg font-semibold">
                {t("mission.quarantineLocked", {
                  amount: formatMoney(carryover.quarantinedReserveCents),
                  releaseDate: carryover.releaseDate,
                })}
              </p>
            </div>
            <div className="flex gap-6 text-right tabular-nums">
              <div>
                <p className="text-xs text-[var(--text-muted)]">{t("mission.decimoSurplus")}</p>
                <p className="text-lg font-semibold text-emerald-400">
                  {formatMoney(carryover.surplusCents)}
                </p>
              </div>
              {carryover.surplusCents > 0 && (
                <div>
                  <p className="text-xs text-[var(--text-muted)]">
                    {t("mission.suggestedPrincipal")}
                  </p>
                  <p className="text-lg font-semibold text-sky-400">
                    {formatMoney(Math.round(carryover.surplusCents * 0.75))}
                  </p>
                </div>
              )}
            </div>
          </div>
        </SpotlightCard>
      )}

      <BentoGrid>
        <SpotlightCard
          className="overflow-visible"
          accent={summary.freeCashCents < 0 ? "danger" : "positive"}
        >
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              {t("mission.freeCashLabel")}
              <StatInfoTooltip
                label={t("mission.infoAria", { title: t("mission.freeCashLabel") })}
                text={t("mission.infoFreeCash", {
                  checking: formatMoney(checking?.balanceCents ?? 0),
                  quarantine: formatMoney(summary.quarantinedCents),
                  unpaid: formatMoney(summary.unpaidCommittedCents),
                  prior: formatMoney(summary.priorCycleUnpaidCents),
                })}
              />
            </span>
            <Wallet className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums">
            {formatMoney(summary.freeCashCents)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
            {t("mission.dailyRunway", {
              amount: formatMoney(summary.dailyAllowanceCents),
              days: summary.remainingDays,
            })}
          </p>
        </SpotlightCard>

        <SpotlightCard className="overflow-visible">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              {t("mission.checkingLabel")}
              <StatInfoTooltip
                label={t("mission.infoAria", { title: t("mission.checkingLabel") })}
                text={t("mission.infoChecking", {
                  balance: formatMoney(checking?.balanceCents ?? 0),
                  unpaid: formatMoney(summary.unpaidCommittedCents),
                })}
              />
            </span>
            <Calendar className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {formatMoney(checking?.balanceCents ?? 0)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
            {t("mission.unpaidBills", { amount: formatMoney(summary.unpaidCommittedCents) })}
          </p>
        </SpotlightCard>

        <SpotlightCard className="overflow-visible" accent="positive">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              {t("mission.savingsLabel")}
              <StatInfoTooltip
                label={t("mission.infoAria", { title: t("mission.savingsLabel") })}
                text={t("mission.infoSavings", {
                  balance: formatMoney(savings?.balanceCents ?? 0),
                  quarantine: formatMoney(summary.quarantinedCents),
                })}
              />
            </span>
            <Wallet className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-400">
            {formatMoney(savings?.balanceCents ?? 0)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
            {t("mission.quarantinedReserve", { amount: formatMoney(summary.quarantinedCents) })}
          </p>
        </SpotlightCard>

        <SpotlightCard className="overflow-visible" accent="danger">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              {t("mission.creditCardLabel")}
              <StatInfoTooltip
                label={t("mission.infoAria", { title: t("mission.creditCardLabel") })}
                text={t("mission.infoCreditCard", {
                  debt: formatMoney(creditCard?.debtCents ?? 0),
                  interest: formatMoney(creditCard?.estimatedMonthlyInterestCents ?? 0),
                })}
              />
            </span>
            <TrendingDown className="h-4 w-4 text-rose-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-rose-400">
            {formatMoney(creditCard?.debtCents ?? 0)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
            {t("mission.estInterest", {
              amount: formatMoney(creditCard?.estimatedMonthlyInterestCents ?? 0),
              closeDate: creditCard?.cycle.currentStatementClose ?? "—",
            })}
          </p>
        </SpotlightCard>
      </BentoGrid>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SpotlightCard className="overflow-visible">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <ShieldAlert className="h-4 w-4 text-amber-400" />
            {t("mission.leaksTitle", { count: leaks.length })}
          </h2>
          {leaks.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--text-muted)]">
              {t("mission.noLeaks", { cycleId: dashboard.payCycleId })}
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {leaks.map((leak, idx) => {
                const leakKey = LEAK_KEY_MAP[leak.code];
                const leakTitleKey = LEAK_TITLE_MAP[leak.code];
                const linkedOb = leak.entityId
                  ? dashboard.obligations.find((o) => o.id === leak.entityId)
                  : undefined;
                return (
                  <li
                    key={`${leak.code}-${leak.entityId ?? idx}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-amber-300">
                        {leakTitleKey ? t(leakTitleKey) : leak.code}
                        {linkedOb ? ` — ${linkedOb.name}` : ""}
                      </span>
                      <p className="text-xs text-[var(--text-muted)]">
                        {leakKey ? t(leakKey) : leak.message}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums text-rose-300">
                      {formatMoney(leak.amountCents)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </SpotlightCard>

        <SpotlightCard className="overflow-visible">
          <h2 className="text-sm font-semibold">{t("mission.forecastTitle")}</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                  <th className="py-2">{t("mission.col.cycle")}</th>
                  <th className="py-2 text-right">{t("mission.col.expectedNet")}</th>
                  <th className="py-2 text-right">{t("mission.col.committed")}</th>
                  <th className="py-2 text-right">{t("mission.col.projectedFree")}</th>
                </tr>
              </thead>
              <tbody>
                {forecast.map((row) => (
                  <tr
                    key={row.payCycleId}
                    className="border-b border-[var(--border-subtle)]/50 last:border-0"
                  >
                    <td className="py-2 font-medium">{row.payCycleId}</td>
                    <td className="py-2 text-right">{formatMoney(row.expectedIncomeCents)}</td>
                    <td className="py-2 text-right text-[var(--text-muted)]">
                      {formatMoney(row.expectedCommittedCents)}
                    </td>
                    <td className="py-2 text-right font-semibold text-emerald-400">
                      {formatMoney(row.projectedFreeCashCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SpotlightCard>
      </div>
    </div>
  );
}
