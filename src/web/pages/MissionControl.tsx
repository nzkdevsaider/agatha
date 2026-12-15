import { Card } from "@/components/legacy-card";
import { type PayCycleId, getCycleDateWindow } from "../../core/calendar";
import { useI18n } from "../i18n";
import type { TranslationKey } from "../i18n/en";
import type { DashboardView, LeakView } from "../lib/api";
import { LOCALE_TAGS } from "../lib/utils";

const LEAK_TITLE_KEYS: Record<string, TranslationKey> = {
  FREE_CASH_OVERSPENT: "leakTitle.FREE_CASH_OVERSPENT",
  STATEMENT_VARIANCE: "leakTitle.STATEMENT_VARIANCE",
  BILL_CREEP: "leakTitle.BILL_CREEP",
  MISSING_RECEIPT: "leakTitle.MISSING_RECEIPT",
};

const LEAK_MESSAGE_KEYS: Record<string, TranslationKey> = {
  FREE_CASH_OVERSPENT: "leak.FREE_CASH_OVERSPENT",
  STATEMENT_VARIANCE: "leak.STATEMENT_VARIANCE",
  BILL_CREEP: "leak.BILL_CREEP",
  MISSING_RECEIPT: "leak.MISSING_RECEIPT",
};

function groupLeaksByKind(leaks: LeakView[]): Array<[string, LeakView[]]> {
  const groups = new Map<string, LeakView[]>();
  for (const leak of leaks) {
    groups.set(leak.code, [...(groups.get(leak.code) ?? []), leak]);
  }
  return [...groups];
}

export function MissionControl({ dashboard }: { dashboard: DashboardView }) {
  const { t, tc, money, date, range, locale } = useI18n();
  const { summary, accounts, creditCards, carryover, leaks, forecast, obligations } = dashboard;
  const checking = accounts.find((account) => account.type === "Checking");
  const savings = accounts.find((account) => account.type === "Savings");
  const cardNames = new Intl.ListFormat(LOCALE_TAGS[locale], { type: "conjunction" });
  const warningsByDueDate = new Map<string, string[]>();
  for (const card of creditCards) {
    if (!card.cycle.settlementWarningActive) continue;
    const dueDate = card.cycle.nextPaymentDueDate;
    warningsByDueDate.set(dueDate, [...(warningsByDueDate.get(dueDate) ?? []), card.name]);
  }

  return (
    <div className="space-y-6">
      {[...warningsByDueDate].map(([dueDate, names]) => (
        <p key={dueDate} className="rounded-xl bg-warning/10 px-4 py-3 text-sm break-words">
          {t("mission.collision", {
            card: cardNames.format(names),
            dueDate: date(dueDate),
          })}
        </p>
      ))}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <Card className="py-8">
          <h2 className="text-sm text-muted-foreground">{t("mission.freeCash")}</h2>
          <p
            className={`mt-2 text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl ${
              summary.freeCashCents < 0 ? "text-danger" : "text-fg"
            }`}
          >
            {money(summary.freeCashCents)}
          </p>
          <p className="mt-3 text-sm text-muted-foreground tabular-nums">
            {tc("mission.dailyRunway", summary.remainingDays, {
              amount: money(summary.dailyAllowanceCents),
            })}
          </p>
        </Card>

        <Card>
          <h2 className="text-sm font-medium">{t("mission.balancesTitle")}</h2>
          <dl className="mt-3 divide-y divide-line text-sm">
            <BalanceRow label={t("mission.checking")} value={money(checking?.balanceCents ?? 0)} />
            <BalanceRow label={t("mission.savings")} value={money(savings?.balanceCents ?? 0)} />
            <BalanceRow
              label={t("mission.quarantine")}
              value={money(summary.quarantinedCents)}
              note={
                carryover
                  ? t("mission.quarantineUntil", { releaseDate: date(carryover.releaseDate) })
                  : undefined
              }
            />
            {carryover && carryover.surplusCents > 0 && (
              <BalanceRow label={t("mission.surplus")} value={money(carryover.surplusCents)} />
            )}
            {creditCards.map((card) => (
              <BalanceRow
                key={card.accountId}
                label={card.name}
                value={money(card.debtCents)}
                note={t("mission.cardDue", { date: date(card.cycle.nextPaymentDueDate) })}
              />
            ))}
          </dl>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4">
        <Card>
          <h2 className="text-sm font-medium">{t("mission.leaksTitle")}</h2>
          {leaks.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">{t("mission.noLeaks")}</p>
          ) : (
            <div className="mt-3 space-y-5">
              {groupLeaksByKind(leaks).map(([kind, items]) => (
                <section key={kind}>
                  <h3 className="text-sm text-muted-foreground">
                    {LEAK_TITLE_KEYS[kind] ? t(LEAK_TITLE_KEYS[kind]) : kind}
                  </h3>
                  <ul className="mt-1 divide-y divide-line text-sm">
                    {items.map((leak, index) => {
                      const obligation = leak.entityId
                        ? obligations.find((candidate) => candidate.id === leak.entityId)
                        : undefined;
                      const messageKey = LEAK_MESSAGE_KEYS[kind];
                      return (
                        <li
                          key={`${kind}-${leak.entityId ?? index}`}
                          className="flex items-center justify-between gap-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="break-words">
                              {obligation?.name ?? (messageKey ? t(messageKey) : leak.message)}
                            </p>
                            {kind === "MISSING_RECEIPT" && (
                              <a
                                href="#/obligations"
                                className="text-primary underline-offset-2 hover:underline"
                              >
                                {t("mission.attachReceipt")}
                              </a>
                            )}
                          </div>
                          <span className="shrink-0 font-medium tabular-nums">
                            {money(leak.amountCents)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h2 id="forecast-title" className="text-sm font-medium">
            {t("mission.forecastTitle")}
          </h2>
          {forecast.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">{t("mission.noForecast")}</p>
          ) : (
            <section aria-labelledby="forecast-title" className="mt-3 relative overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-line text-xs text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 text-left font-normal">
                      {t("mission.col.cycle")}
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-normal max-sm:hidden">
                      {t("mission.col.income")}
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-normal max-sm:hidden">
                      {t("mission.col.committed")}
                    </th>
                    <th scope="col" className="py-2 pl-3 text-right font-normal">
                      {t("mission.col.projectedFree")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {forecast.map((row) => {
                    const cycle = getCycleDateWindow(row.payCycleId as PayCycleId);
                    return (
                      <tr key={row.payCycleId} className="border-b border-line last:border-0">
                        <th
                          scope="row"
                          className="py-2 pr-3 text-left font-normal sm:whitespace-nowrap"
                        >
                          {range(cycle.startDate, cycle.endDate)}
                        </th>
                        <td className="px-3 py-2 text-right max-sm:hidden">
                          {money(row.expectedIncomeCents)}
                        </td>
                        <td className="px-3 py-2 text-right text-muted-foreground max-sm:hidden">
                          {money(row.expectedCommittedCents)}
                        </td>
                        <td
                          className={`py-2 pl-3 text-right font-medium ${
                            row.projectedFreeCashCents < 0 ? "text-danger" : ""
                          }`}
                        >
                          {money(row.projectedFreeCashCents)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}
        </Card>
      </div>
    </div>
  );
}

function BalanceRow({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="min-w-0">
        <span className="break-words">{label}</span>
        {note && <span className="block text-xs text-muted-foreground">{note}</span>}
      </dt>
      <dd className="shrink-0 tabular-nums">{value}</dd>
    </div>
  );
}
