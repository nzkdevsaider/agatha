import { AlertTriangle, Calendar, ShieldAlert, TrendingDown, Wallet } from "lucide-react";
import { BentoGrid } from "../components/ui/bento-grid";
import { SpotlightCard } from "../components/ui/spotlight-card";
import type { DashboardView } from "../lib/api";
import { formatMoney } from "../lib/utils";

export function MissionControl({ dashboard }: { dashboard: DashboardView }) {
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
            <p className="font-semibold">Same-Day Payday & Credit Card Due Date Collision</p>
            <p className="text-amber-200/80">
              Credit card payment is due on {creditCard.cycle.nextPaymentDueDate} (
              {creditCard.cycle.daysUntilDue} days remaining) — same day as Q15 payroll. Fund the
              payment early to avoid ACH clearing delays before the{" "}
              {creditCard.cycle.currentStatementClose} closing date.
            </p>
          </div>
        </div>
      )}

      {carryover && (
        <SpotlightCard accent="warning">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-wider text-amber-300">
                Carryover Quarantine Active ({carryover.payCycleId})
              </p>
              <p className="mt-1 text-lg font-semibold">
                {formatMoney(carryover.quarantinedReserveCents)} locked until{" "}
                {carryover.releaseDate}
              </p>
            </div>
            <div className="flex gap-6 text-right tabular-nums">
              <div>
                <p className="text-xs text-[var(--text-muted)]">True Decimo Surplus</p>
                <p className="text-lg font-semibold text-emerald-400">
                  {formatMoney(carryover.surplusCents)}
                </p>
              </div>
              {carryover.surplusCents > 0 && (
                <div>
                  <p className="text-xs text-[var(--text-muted)]">Suggested Extra CC Principal</p>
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
            <span>Safe-to-Spend Free Cash</span>
            <Wallet className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums">
            {formatMoney(summary.freeCashCents)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
            {formatMoney(summary.dailyAllowanceCents)} / day across {summary.remainingDays}{" "}
            remaining days
          </p>
        </SpotlightCard>

        <SpotlightCard>
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Physical Checking / Debit</span>
            <Calendar className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {formatMoney(checking?.balanceCents ?? 0)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
            Unpaid cycle bills: {formatMoney(summary.unpaidCommittedCents)}
          </p>
        </SpotlightCard>

        <SpotlightCard accent="positive">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Emergency Savings</span>
            <Wallet className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-400">
            {formatMoney(savings?.balanceCents ?? 0)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
            Quarantined reserve: {formatMoney(summary.quarantinedCents)}
          </p>
        </SpotlightCard>

        <SpotlightCard accent="danger">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Credit Card Debt (2%/mo)</span>
            <TrendingDown className="h-4 w-4 text-rose-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-rose-400">
            {formatMoney(creditCard?.debtCents ?? 0)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
            Est. interest: {formatMoney(creditCard?.estimatedMonthlyInterestCents ?? 0)} | Close{" "}
            {creditCard?.cycle.currentStatementClose ?? "—"}
          </p>
        </SpotlightCard>
      </BentoGrid>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SpotlightCard>
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <ShieldAlert className="h-4 w-4 text-amber-400" />
            Leak Detection Signals ({leaks.length})
          </h2>
          {leaks.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--text-muted)]">
              No active cash-flow leaks or missing receipts in {dashboard.payCycleId}.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {leaks.map((leak, idx) => (
                <li
                  key={`${leak.code}-${leak.entityId ?? idx}`}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm"
                >
                  <div>
                    <span className="font-medium text-amber-300">{leak.code}</span>
                    <p className="text-xs text-[var(--text-muted)]">{leak.message}</p>
                  </div>
                  <span className="font-semibold tabular-nums text-rose-300">
                    {formatMoney(leak.amountCents)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SpotlightCard>

        <SpotlightCard>
          <h2 className="text-sm font-semibold">Rolling 6-Cycle Forecast</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                  <th className="py-2">Cycle</th>
                  <th className="py-2 text-right">Expected Net</th>
                  <th className="py-2 text-right">Committed</th>
                  <th className="py-2 text-right">Projected Free</th>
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
