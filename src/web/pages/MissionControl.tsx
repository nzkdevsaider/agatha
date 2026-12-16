import { DataTable, type DataTableFeatures } from "@/components/data-table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { ColumnDef } from "@tanstack/react-table";
import { LayoutTemplate, TriangleAlert, Undo2 } from "lucide-react";
import { Suspense, lazy, useMemo, useState } from "react";
import { type PayCycleId, getCycleDateWindow } from "../../core/calendar";
import {
  type DashboardWidget,
  SECTION_CONTENT,
  evaluateDataset,
  evaluateMetric,
} from "../../core/dashboard";
import { useI18n } from "../i18n";
import type { TranslationKey } from "../i18n/en";
import { type DashboardView, type ForecastRowView, type LeakView, api } from "../lib/api";
import { LOCALE_TAGS } from "../lib/utils";
import { FlipCard } from "./dashboard/FlipCard";
import { MetricFormula, MismatchBadge, Sources } from "./dashboard/FormulaMath";

const VegaChart = lazy(() => import("./dashboard/VegaChart"));

const SPAN_CLASSES: Record<number, string> = {
  1: "lg:col-span-1",
  2: "lg:col-span-2",
  3: "lg:col-span-3",
  4: "lg:col-span-4",
  5: "lg:col-span-5",
  6: "lg:col-span-6",
  7: "lg:col-span-7",
  8: "lg:col-span-8",
  9: "lg:col-span-9",
  10: "lg:col-span-10",
  11: "lg:col-span-11",
  12: "lg:col-span-12",
};

const SECTION_TITLE_KEYS: Record<"balances" | "leaks" | "forecast", TranslationKey> = {
  balances: "mission.balancesTitle",
  leaks: "mission.leaksTitle",
  forecast: "mission.forecastTitle",
};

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

export function MissionControl({
  dashboard,
  onMutated,
}: {
  dashboard: DashboardView;
  onMutated: () => Promise<void>;
}) {
  const { t, date, locale } = useI18n();
  const [pending, setPending] = useState(false);
  const cardNames = new Intl.ListFormat(LOCALE_TAGS[locale], { type: "conjunction" });
  const warningsByDueDate = new Map<string, string[]>();
  for (const card of dashboard.creditCards) {
    if (!card.cycle.settlementWarningActive) continue;
    const dueDate = card.cycle.nextPaymentDueDate;
    warningsByDueDate.set(dueDate, [...(warningsByDueDate.get(dueDate) ?? []), card.name]);
  }

  async function changeLayout(action: () => Promise<unknown>) {
    setPending(true);
    try {
      await action();
      await onMutated();
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : t("records.requestFailed"),
        type: "error",
      });
    } finally {
      setPending(false);
    }
  }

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

      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={pending || !dashboard.canUndoLayout}
          onClick={() => void changeLayout(api.undoDashboardLayout)}
        >
          <Undo2 data-icon="inline-start" aria-hidden="true" />
          {t("dashboard.undo")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => void changeLayout(api.resetDashboardLayout)}
        >
          <LayoutTemplate data-icon="inline-start" aria-hidden="true" />
          {t("dashboard.reset")}
        </Button>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        {dashboard.layout.widgets.map((widget) => (
          <Widget
            key={widget.id}
            widget={widget}
            dashboard={dashboard}
            className={SPAN_CLASSES[widget.span]}
          />
        ))}
      </div>
    </div>
  );
}

function Widget({
  widget,
  dashboard,
  className,
}: {
  widget: DashboardWidget;
  dashboard: DashboardView;
  className?: string;
}) {
  const { t } = useI18n();
  if (widget.kind === "metric") {
    const metric = dashboard.metrics[widget.metric] ?? evaluateMetric(widget.metric, dashboard);
    return (
      <FlipCard
        className={className}
        title={t(`dashboard.metric.${widget.metric}` as TranslationKey)}
        front={<MetricValue metricId={widget.metric} dashboard={dashboard} value={metric.value} />}
        back={<MetricFormula metric={metric} />}
      />
    );
  }
  if (widget.kind === "chart") {
    return <ChartWidget widget={widget} dashboard={dashboard} className={className} />;
  }
  const content = SECTION_CONTENT[widget.section];
  return (
    <FlipCard
      className={className}
      title={t(SECTION_TITLE_KEYS[widget.section])}
      front={<SectionBody section={widget.section} dashboard={dashboard} />}
      back={
        <div className="flex flex-col gap-6">
          {content.metrics.map((id) => (
            <section key={id} className="flex flex-col gap-2">
              <h3 className="font-medium text-sm">
                {t(`dashboard.metric.${id}` as TranslationKey)}
              </h3>
              <MetricFormula metric={evaluateMetric(id, dashboard)} />
            </section>
          ))}
          {content.datasets.map((id) => (
            <DatasetDefinition key={id} datasetId={id} dashboard={dashboard} />
          ))}
        </div>
      }
    />
  );
}

function MetricValue({
  metricId,
  dashboard,
  value,
}: {
  metricId: string;
  dashboard: DashboardView;
  value: number;
}) {
  const { tc, money } = useI18n();
  return (
    <div className="flex flex-col gap-2">
      <p
        className={cn(
          "font-semibold text-4xl tabular-nums tracking-tight",
          value < 0 && "text-danger",
        )}
      >
        {money(value)}
      </p>
      {metricId === "freeCash" && (
        <p className="text-muted-foreground text-sm tabular-nums">
          {tc("mission.dailyRunway", dashboard.summary.remainingDays, {
            amount: money(dashboard.summary.dailyAllowanceCents),
          })}
        </p>
      )}
    </div>
  );
}

function ChartWidget({
  widget,
  dashboard,
  className,
}: {
  widget: Extract<DashboardWidget, { kind: "chart" }>;
  dashboard: DashboardView;
  className?: string;
}) {
  const { t } = useI18n();
  const rows = useMemo(
    () => evaluateDataset(widget.dataset, dashboard).rows,
    [widget.dataset, dashboard],
  );
  const title = widget.title ?? t(`dashboard.dataset.${widget.dataset}` as TranslationKey);
  return (
    <FlipCard
      className={className}
      title={title}
      front={
        <Suspense
          fallback={
            <Skeleton
              className="w-full"
              style={{ height: widget.height }}
              aria-label={t("dashboard.chartLoading")}
            />
          }
        >
          <VegaChart spec={widget.spec} rows={rows} height={widget.height} label={title} />
        </Suspense>
      }
      back={
        <div className="flex flex-col gap-4">
          <DatasetDefinition datasetId={widget.dataset} dashboard={dashboard} />
          <details className="text-xs">
            <summary className="cursor-pointer text-muted-foreground">
              {t("dashboard.spec")}
            </summary>
            <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-muted p-2">
              {JSON.stringify(widget.spec, null, 2)}
            </pre>
          </details>
        </div>
      }
    />
  );
}

function DatasetDefinition({
  datasetId,
  dashboard,
}: {
  datasetId: Parameters<typeof evaluateDataset>[0];
  dashboard: DashboardView;
}) {
  const { t, tc } = useI18n();
  const dataset = evaluateDataset(datasetId, dashboard);
  return (
    <section className="flex flex-col gap-2 text-sm">
      <h3 className="font-medium">
        {t(`dashboard.dataset.${datasetId}` as TranslationKey)}{" "}
        <span className="font-normal text-muted-foreground">
          · {tc("dashboard.rows", dataset.rows.length)}
        </span>
      </h3>
      <p className="text-muted-foreground text-xs">{t("dashboard.fields")}</p>
      <ul className="flex flex-col gap-1">
        {dataset.fields.map((field) => (
          <li key={field.name} className="text-xs">
            <code>{field.name}</code>
            {field.formula && (
              <>
                {" "}
                <code className="text-muted-foreground">{field.formula}</code>
              </>
            )}
          </li>
        ))}
      </ul>
      <Sources sources={dataset.sources} />
      <MismatchBadge verified={dataset.verified} />
    </section>
  );
}

function SectionBody({
  section,
  dashboard,
}: {
  section: "balances" | "leaks" | "forecast";
  dashboard: DashboardView;
}) {
  if (section === "balances") return <BalancesSection dashboard={dashboard} />;
  if (section === "leaks") return <LeaksSection dashboard={dashboard} />;
  return <ForecastSection dashboard={dashboard} />;
}

function BalancesSection({ dashboard }: { dashboard: DashboardView }) {
  const { t, money, date } = useI18n();
  const { summary, accounts, creditCards, carryover } = dashboard;
  const checking = accounts.find((account) => account.type === "Checking");
  const savings = accounts.find((account) => account.type === "Savings");
  return (
    <dl className="divide-y text-sm">
      <BalanceRow label={t("mission.checking")} value={money(checking?.balanceCents ?? 0)} />
      <BalanceRow label={t("mission.savings")} value={money(savings?.balanceCents ?? 0)} />
      {carryover && (
        <BalanceRow
          label={t("mission.quarantine")}
          value={money(summary.quarantinedCents)}
          note={t("mission.quarantineUntil", { releaseDate: date(carryover.releaseDate) })}
        />
      )}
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
  );
}

function LeaksSection({ dashboard }: { dashboard: DashboardView }) {
  const { t, money } = useI18n();
  const { leaks, obligations } = dashboard;
  return (
    <>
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
    </>
  );
}

function ForecastSection({ dashboard }: { dashboard: DashboardView }) {
  const { t, money, range } = useI18n();
  const { forecast } = dashboard;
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
    <>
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
    </>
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
