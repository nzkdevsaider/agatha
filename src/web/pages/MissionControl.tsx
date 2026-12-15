import { AlertTriangle, Calendar, ShieldAlert, TrendingDown, Wallet } from "lucide-react";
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
        <SpotlightCard accent={summary.freeCashCents < 0 ? "danger" : "positive"}>
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>{t("mission.freeCashLabel")}</span>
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

        <SpotlightCard>
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>{t("mission.checkingLabel")}</span>
            <Calendar className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {formatMoney(checking?.balanceCents ?? 0)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
            {t("mission.unpaidBills", { amount: formatMoney(summary.unpaidCommittedCents) })}
          </p>
        </SpotlightCard>

        <SpotlightCard accent="positive">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>{t("mission.savingsLabel")}</span>
            <Wallet className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-400">
            {formatMoney(savings?.balanceCents ?? 0)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
            {t("mission.quarantinedReserve", { amount: formatMoney(summary.quarantinedCents) })}
          </p>
        </SpotlightCard>

        <SpotlightCard accent="danger">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>{t("mission.creditCardLabel")}</span>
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
        <SpotlightCard>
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

        <SpotlightCard>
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
