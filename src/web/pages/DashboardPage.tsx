import { DataTable, type DataTableFeatures } from "@/components/organisms/data-table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, TriangleAlert } from "lucide-react";
import { Suspense, lazy, useMemo, useRef, useState } from "react";
import { type PayCycleId, getCycleDateWindow } from "../../core/calendar";
import {
  type DashboardFacts,
  type DashboardLayout,
  type DashboardWidget,
  type MetricEvaluation,
  type MetricId,
  type RangeId,
  SECTION_CONTENT,
  applyRange,
  evaluateDataset,
  evaluateMetric,
  removeWidget,
  renameWidget,
  restoreWidget,
  widgetRows,
} from "../../core/dashboard";
import { datasetsInSpec, metricsInSpec } from "../../core/widget-catalog";
import { FlipCard, WidgetIdContext } from "../components/molecules/FlipCard";
import { MetricFormula, MismatchBadge, Sources } from "../components/molecules/FormulaMath";
import { CustomWidgetContent } from "../components/organisms/dashboard/CustomWidgetContent";
import { DashboardGrid, ROW_HEIGHT_PX } from "../components/organisms/dashboard/DashboardGrid";
import {
  LayoutHistoryDialog,
  SECTION_TITLE_KEYS,
} from "../components/organisms/dashboard/LayoutHistoryDialog";
import { RenameWidgetDialog } from "../components/organisms/dashboard/RenameWidgetDialog";
import { useI18n } from "../i18n";
import type { TranslationKey } from "../i18n/en";
import { type DashboardView, type ForecastRowView, type LeakView, api } from "../lib/api";
import { LOCALE_TAGS } from "../lib/utils";

const VegaChart = lazy(() => import("../components/organisms/dashboard/VegaChart"));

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

const GRID_GAP_PX = 16;
const CARD_CHROME_PX = 80;

function widgetTitle(widget: DashboardWidget, t: (key: TranslationKey) => string): string {
  if (widget.kind === "custom") return widget.title;
  if (widget.title) return widget.title;
  if (widget.kind === "metric") return t(`dashboard.metric.${widget.metric}` as TranslationKey);
  if (widget.kind === "chart") {
    return t(`dashboard.dataset.${widget.dataset}` as TranslationKey);
  }
  return t(SECTION_TITLE_KEYS[widget.section]);
}

function useMetricFormatter() {
  const { tc, money } = useI18n();
  return (metric: Pick<MetricEvaluation, "value" | "unit">) =>
    metric.unit === "days" ? tc("dashboard.days", metric.value) : money(metric.value);
}

function chartHeightForRows(rows: number): number {
  return rows * ROW_HEIGHT_PX + (rows - 1) * GRID_GAP_PX - CARD_CHROME_PX;
}

function groupLeaksByKind(leaks: LeakView[]): Array<[string, LeakView[]]> {
  const groups = new Map<string, LeakView[]>();
  for (const leak of leaks) {
    groups.set(leak.code, [...(groups.get(leak.code) ?? []), leak]);
  }
  return [...groups];
}

const UNDO_TOAST_TIMEOUT_MS = 10_000;

export function DashboardPage({
  dashboard,
  onMutated,
}: {
  dashboard: DashboardView;
  onMutated: () => Promise<void>;
}) {
  const { t, date, locale, secret } = useI18n();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DashboardLayout | null>(null);
  const [saving, setSaving] = useState(false);
  const layout = draft ?? dashboard.layout;
  const removalToastIds = useRef<string[]>([]);
  const [renaming, setRenaming] = useState<{ widget: DashboardWidget; title: string } | null>(null);

  function cancelEditing() {
    for (const toastId of removalToastIds.current) toast.close(toastId);
    removalToastIds.current = [];
    setDraft(null);
    setEditing(false);
  }

  function removeFromDraft(widget: DashboardWidget) {
    const index = layout.widgets.findIndex((candidate) => candidate.id === widget.id);
    setDraft((current) => (current ? removeWidget(current, widget.id) : current));
    const toastId: string = toast.add({
      title: t("dashboard.widgetRemoved", { title: widgetTitle(widget, t) }),
      type: "success",
      timeout: UNDO_TOAST_TIMEOUT_MS,
      actionProps: {
        children: t("dashboard.restoreWidget"),
        onClick: () => {
          setDraft((current) => (current ? restoreWidget(current, widget, index) : current));
          toast.close(toastId);
        },
      },
    });
    removalToastIds.current.push(toastId);
  }

  async function saveEditing() {
    if (!draft || JSON.stringify(draft) === JSON.stringify(dashboard.layout)) {
      cancelEditing();
      return;
    }
    setSaving(true);
    try {
      await api.saveDashboardLayout(draft);
      await onMutated();
      cancelEditing();
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : t("records.requestFailed"),
        type: "error",
      });
    } finally {
      setSaving(false);
    }
  }
  const cardNames = new Intl.ListFormat(LOCALE_TAGS[locale], { type: "conjunction" });
  const warningsByDueDate = new Map<string, string[]>();
  for (const card of dashboard.creditCards) {
    if (!card.cycle.settlementWarningActive) continue;
    const dueDate = card.cycle.nextPaymentDueDate;
    warningsByDueDate.set(dueDate, [...(warningsByDueDate.get(dueDate) ?? []), secret(card.name)]);
  }

  return (
    <div className="flex flex-col gap-6">
      {[...warningsByDueDate].map(([dueDate, names]) => (
        <Alert key={dueDate} className="border-warning/40 bg-warning/10">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription className="text-foreground [overflow-wrap:anywhere]">
            {t("dashboard.collision", {
              card: cardNames.format(names),
              dueDate: date(dueDate),
            })}
          </AlertDescription>
        </Alert>
      ))}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {editing ? (
          <>
            <Button variant="outline" size="sm" disabled={saving} onClick={cancelEditing}>
              {t("dashboard.cancel")}
            </Button>
            <Button size="sm" disabled={saving} onClick={saveEditing}>
              {saving && <Spinner />}
              {t("dashboard.saveLayout")}
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="outline"
              size="sm"
              className="hidden lg:inline-flex"
              onClick={() => {
                setDraft(dashboard.layout);
                setEditing(true);
              }}
            >
              <Pencil aria-hidden="true" />
              {t("dashboard.edit")}
            </Button>
            <LayoutHistoryDialog onRestored={onMutated} />
          </>
        )}
      </div>

      <DashboardGrid
        layout={layout}
        editing={editing}
        onChange={setDraft}
        onRemove={removeFromDraft}
        onRename={(widget) => setRenaming({ widget, title: widgetTitle(widget, t) })}
        titleOf={(widget) => widgetTitle(widget, t)}
      >
        {(widget) => (
          <WidgetIdContext.Provider value={widget.id}>
            <Widget widget={widget} dashboard={dashboard} className="h-full" />
          </WidgetIdContext.Provider>
        )}
      </DashboardGrid>
      <RenameWidgetDialog
        target={renaming}
        onClose={() => setRenaming(null)}
        onRename={(widget, title) => {
          setDraft((current) => (current ? renameWidget(current, widget.id, title) : current));
          setRenaming(null);
        }}
      />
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
        title={widgetTitle(widget, t)}
        front={<MetricValue metric={metric} dashboard={dashboard} />}
        back={<MetricFormula metric={metric} />}
      />
    );
  }
  if (widget.kind === "chart") {
    return <ChartWidget widget={widget} dashboard={dashboard} className={className} />;
  }
  if (widget.kind === "custom") {
    return <CustomWidget widget={widget} dashboard={dashboard} className={className} />;
  }
  const content = SECTION_CONTENT[widget.section];
  return (
    <FlipCard
      className={className}
      title={widgetTitle(widget, t)}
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
  metric,
  dashboard,
}: { metric: MetricEvaluation; dashboard: DashboardView }) {
  const { tc, money } = useI18n();
  const formatMetric = useMetricFormatter();
  return (
    <div className="flex flex-col gap-2">
      <p
        className={cn(
          "font-semibold text-2xl tabular-nums tracking-tight @[13rem]:text-4xl",
          metric.value < 0 && "text-danger",
        )}
      >
        {formatMetric(metric)}
      </p>
      {metric.id === "freeCash" && (
        <p className="text-muted-foreground text-sm tabular-nums">
          {tc("dashboard.dailyRunway", dashboard.summary.remainingDays, {
            amount: money(dashboard.summary.dailyAllowanceCents),
          })}
        </p>
      )}
    </div>
  );
}

function CustomWidget({
  widget,
  dashboard,
  className,
}: {
  widget: Extract<DashboardWidget, { kind: "custom" }>;
  dashboard: DashboardView;
  className?: string;
}) {
  const { t, money } = useI18n();
  const formatMetric = useMetricFormatter();
  const metricOf = (id: MetricId) => dashboard.metrics[id] ?? evaluateMetric(id, dashboard);
  const metricIds = metricsInSpec(widget.spec as { elements: Record<string, unknown> });
  return (
    <FlipCard
      className={className}
      title={widget.title}
      front={
        <CustomWidgetContent
          spec={widget.spec}
          metricOf={metricOf}
          labelOf={(id) => t(`dashboard.metric.${id}` as TranslationKey)}
          format={formatMetric}
          rowsOf={(id) => evaluateDataset(id, dashboard).rows}
          formatUsd={(dollars) => money(Math.round(dollars * 100))}
        />
      }
      back={
        <div className="flex flex-col gap-6">
          {metricIds.map((id) => (
            <section key={id} className="flex flex-col gap-2">
              <h3 className="font-medium text-sm">
                {t(`dashboard.metric.${id}` as TranslationKey)}
              </h3>
              <MetricFormula metric={metricOf(id)} />
            </section>
          ))}
          {datasetsInSpec(widget.spec as { elements: Record<string, unknown> }).map((id) => (
            <DatasetDefinition key={id} datasetId={id} dashboard={dashboard} />
          ))}
        </div>
      }
    />
  );
}

const HEADLINE_HEIGHT_PX = 60;
const FILTER_HEIGHT_PX = 40;

function ChartHeadline({
  metricIds,
  facts,
}: {
  metricIds: MetricId[];
  facts: DashboardFacts;
}) {
  const { t } = useI18n();
  const formatMetric = useMetricFormatter();
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-1" style={{ minHeight: HEADLINE_HEIGHT_PX - 12 }}>
      {metricIds.map((id) => {
        const metric = evaluateMetric(id, facts);
        const value = metric.value;
        const signed = id === "netWorthChange" && value > 0 ? "+" : "";
        return (
          <div key={id} className="flex flex-col">
            <dt className="text-xs text-muted-foreground">
              {t(`dashboard.metric.${id}` as TranslationKey)}
            </dt>
            <dd
              className={cn(
                "font-semibold text-xl tabular-nums tracking-tight",
                value < 0 && "text-danger",
              )}
            >
              {signed}
              {formatMetric(metric)}
            </dd>
          </div>
        );
      })}
    </dl>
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
  const rangeFilter = widget.filters?.range;
  const [range, setRange] = useState<RangeId>(rangeFilter?.default ?? "all");
  const facts = useMemo(() => applyRange(dashboard, range), [dashboard, range]);
  const rows = useMemo(() => evaluateDataset(widget.dataset, facts).rows, [widget.dataset, facts]);
  const title = widgetTitle(widget, t);
  const chartHeight =
    chartHeightForRows(widgetRows(widget)) -
    (widget.headline ? HEADLINE_HEIGHT_PX : 0) -
    (rangeFilter ? FILTER_HEIGHT_PX : 0);
  return (
    <FlipCard
      className={className}
      title={title}
      front={
        <div className="flex flex-col gap-3">
          {rangeFilter && (
            <ToggleGroup
              aria-label={t("dashboard.rangeLabel")}
              variant="outline"
              size="sm"
              value={[range]}
              onValueChange={(values) => {
                const next = values.find((value) => value !== range);
                if (next) setRange(next as RangeId);
              }}
            >
              {rangeFilter.options.map((option) => (
                <ToggleGroupItem key={option} value={option} className="tabular-nums">
                  {t(`dashboard.range.${option}` as TranslationKey)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
          {widget.headline && <ChartHeadline metricIds={widget.headline} facts={facts} />}
          <Suspense
            fallback={
              <Skeleton
                className="w-full"
                style={{ height: chartHeight }}
                aria-label={t("dashboard.chartLoading")}
              />
            }
          >
            <VegaChart spec={widget.spec} rows={rows} height={chartHeight} label={title} />
          </Suspense>
        </div>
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
  const { t, money, date, secret } = useI18n();
  const { summary, accounts, creditCards, carryover } = dashboard;
  const checking = accounts.find((account) => account.type === "Checking");
  const savings = accounts.find((account) => account.type === "Savings");
  return (
    <dl className="divide-y text-sm">
      <BalanceRow label={t("dashboard.checking")} value={money(checking?.balanceCents ?? 0)} />
      <BalanceRow label={t("dashboard.savings")} value={money(savings?.balanceCents ?? 0)} />
      {carryover && (
        <BalanceRow
          label={t("dashboard.quarantine")}
          value={money(summary.quarantinedCents)}
          note={t("dashboard.quarantineUntil", { releaseDate: date(carryover.releaseDate) })}
        />
      )}
      {carryover && carryover.surplusCents > 0 && (
        <BalanceRow label={t("dashboard.surplus")} value={money(carryover.surplusCents)} />
      )}
      {creditCards.map((card) => (
        <BalanceRow
          key={card.accountId}
          label={secret(card.name)}
          value={money(card.debtCents)}
          note={t("dashboard.cardDue", { date: date(card.cycle.nextPaymentDueDate) })}
        />
      ))}
    </dl>
  );
}

function LeaksSection({ dashboard }: { dashboard: DashboardView }) {
  const { t, money, secret } = useI18n();
  const { leaks, obligations } = dashboard;
  return (
    <>
      {leaks.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyDescription>{t("dashboard.noLeaks")}</EmptyDescription>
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
                          {secret(obligation?.name) ?? (messageKey ? t(messageKey) : leak.message)}
                        </p>
                        {kind === "MISSING_RECEIPT" && (
                          <Button
                            variant="link"
                            size="sm"
                            className="h-auto p-0"
                            nativeButton={false}
                            render={(props) => <a {...props} href="#/obligations" />}
                          >
                            {t("dashboard.attachReceipt")}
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
        header: () => t("dashboard.col.cycle"),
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
        meta: { className: "hidden @md:table-cell" },
        header: () => <div className="text-right">{t("dashboard.col.income")}</div>,
        cell: ({ row }) => (
          <div className="text-right tabular-nums">{money(row.original.expectedIncomeCents)}</div>
        ),
      },
      {
        id: "committed",
        meta: { className: "hidden @md:table-cell" },
        header: () => <div className="text-right">{t("dashboard.col.committed")}</div>,
        cell: ({ row }) => (
          <div className="text-right text-muted-foreground tabular-nums">
            {money(row.original.expectedCommittedCents)}
          </div>
        ),
      },
      {
        id: "projectedFree",
        header: () => <div className="text-right">{t("dashboard.col.projectedFree")}</div>,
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
            <EmptyDescription>{t("dashboard.noForecast")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="[&_th]:whitespace-normal @max-[14rem]:[&_table]:text-xs @max-[14rem]:[&_td]:px-1.5 @max-[14rem]:[&_th]:px-1.5">
          <DataTable
            columns={forecastColumns}
            data={forecast}
            getRowId={(row) => row.payCycleId}
            empty={null}
          />
        </div>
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
