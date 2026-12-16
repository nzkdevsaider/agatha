import { DataTable, type DataTableFeatures } from "@/components/data-table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import type { ColumnDef } from "@tanstack/react-table";
import { TriangleAlert } from "lucide-react";
import { useMemo } from "react";
import { type PayCycleId, getCycleDateWindow } from "../../core/calendar";
import { useI18n } from "../i18n";
import type { TranslationKey } from "../i18n/en";
import type { DashboardView, ForecastRowView, LeakView } from "../lib/api";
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

  const forecastColumns = useMemo<ColumnDef<DataTableFeatures, ForecastRowView>[]>(
    () => [
      {
        id: "cycle",
        header: () => t("mission.col.cycle"),
        cell: ({ row }) => {
          const cycle = getCycleDateWindow(row.original.payCycleId as PayCycleId);
          return (
            <span className="whitespace-normal tabular-nums">
              {range(cycle.startDate, cycle.endDate)}
            </span>
          );
        },
      },
      {
        id: "income",
        meta: { className: "hidden sm:table-cell" },
        header: () => <div className="text-right">{t("mission.col.income")}</div>,
        cell: ({ row }) => (
          <div className="text-right tabular-nums">{money(row.original.expectedIncomeCents)}</div>
        ),
      },
      {
        id: "committed",
        meta: { className: "hidden sm:table-cell" },
        header: () => <div className="text-right">{t("mission.col.committed")}</div>,
        cell: ({ row }) => (
          <div className="text-right text-muted-foreground tabular-nums">
            {money(row.original.expectedCommittedCents)}
          </div>
        ),
      },
      {
        id: "projectedFree",
        header: () => <div className="text-right">{t("mission.col.projectedFree")}</div>,
        cell: ({ row }) => (
          <div
            className={cn(
              "text-right font-medium tabular-nums",
              row.original.projectedFreeCashCents < 0 && "text-danger",
            )}
          >
            {money(row.original.projectedFreeCashCents)}
          </div>
        ),
      },
    ],
    [money, range, t],
  );

  return (
    <div className="flex flex-col gap-6">
      {[...warningsByDueDate].map(([dueDate, names]) => (
        <Alert key={dueDate} className="border-warning/40 bg-warning/10">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription className="text-foreground [overflow-wrap:anywhere]">
            {t("mission.collision", {
              card: cardNames.format(names),
              dueDate: date(dueDate),
            })}
          </AlertDescription>
        </Alert>
      ))}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-muted-foreground">
              <h2>{t("mission.freeCash")}</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p
              className={cn(
                "font-semibold text-4xl tabular-nums tracking-tight sm:text-5xl",
                summary.freeCashCents < 0 && "text-danger",
              )}
            >
              {money(summary.freeCashCents)}
            </p>
            <p className="text-muted-foreground text-sm tabular-nums">
              {tc("mission.dailyRunway", summary.remainingDays, {
                amount: money(summary.dailyAllowanceCents),
              })}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2>{t("mission.balancesTitle")}</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y text-sm">
              <BalanceRow
                label={t("mission.checking")}
                value={money(checking?.balanceCents ?? 0)}
              />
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
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>{t("mission.leaksTitle")}</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {leaks.length === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyDescription>{t("mission.noLeaks")}</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="flex flex-col gap-5">
                {groupLeaksByKind(leaks).map(([kind, items]) => (
                  <section key={kind} className="flex flex-col gap-1">
                    <h3 className="text-muted-foreground text-sm">
                      {LEAK_TITLE_KEYS[kind] ? t(LEAK_TITLE_KEYS[kind]) : kind}
                    </h3>
                    <ul className="divide-y text-sm">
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
                            <div className="flex min-w-0 flex-col items-start">
                              <p className="[overflow-wrap:anywhere]">
                                {obligation?.name ?? (messageKey ? t(messageKey) : leak.message)}
                              </p>
                              {kind === "MISSING_RECEIPT" && (
                                <Button
                                  variant="link"
                                  size="sm"
                                  className="h-auto p-0"
                                  nativeButton={false}
                                  render={(props) => <a {...props} href="#/obligations" />}
                                >
                                  {t("mission.attachReceipt")}
                                </Button>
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
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2>{t("mission.forecastTitle")}</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {forecast.length === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyDescription>{t("mission.noForecast")}</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <DataTable
                columns={forecastColumns}
                data={forecast}
                getRowId={(row) => row.payCycleId}
                empty={null}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function BalanceRow({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="min-w-0">
        <span className="[overflow-wrap:anywhere]">{label}</span>
        {note && <span className="block text-muted-foreground text-xs">{note}</span>}
      </dt>
      <dd className="shrink-0 tabular-nums">{value}</dd>
    </div>
  );
}
