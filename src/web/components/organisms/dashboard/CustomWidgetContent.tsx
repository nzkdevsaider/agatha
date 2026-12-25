import { DataTable, type DataTableFeatures } from "@/components/organisms/data-table";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Spec } from "@json-render/core";
import { JSONUIProvider, Renderer, defineRegistry } from "@json-render/react";
import type { ColumnDef } from "@tanstack/react-table";
import { createContext, useContext } from "react";
import {
  type DatasetId,
  type DatasetRow,
  type MetricEvaluation,
  type MetricId,
  selectRows,
} from "../../../../core/dashboard";
import { cardState, widgetCatalog } from "../../../../core/widget-catalog";
import { useI18n } from "../../../i18n";

const isMoney = (format: string | null) => format === "money" || format === "usd";

interface MetricPresenter {
  metricOf: (id: MetricId) => MetricEvaluation;
  labelOf: (id: MetricId) => string;
  format: (metric: MetricEvaluation) => string;
  rowsOf: (dataset: DatasetId) => DatasetRow[];
  formatAmount: (dollars: number) => string;
}

const MetricPresenterContext = createContext<MetricPresenter | null>(null);

function useMetricPresenter(): MetricPresenter {
  const presenter = useContext(MetricPresenterContext);
  if (!presenter) throw new Error("Custom widget components need a MetricPresenterContext");
  return presenter;
}

const BADGE_TONE_CLASSES = {
  default: "",
  warning: "bg-warning/15 text-foreground",
  danger: "bg-destructive/10 text-destructive",
} as const;

const { registry } = defineRegistry(widgetCatalog, {
  components: {
    Stack: ({ props, children }) => (
      <div className={cn("flex flex-col", props.gap === "md" ? "gap-3" : "gap-1.5")}>
        {children}
      </div>
    ),
    MetricValue: ({ props }) => {
      const { metricOf, format } = useMetricPresenter();
      const metric = metricOf(props.metric);
      return (
        <p
          className={cn(
            "font-semibold text-2xl tabular-nums tracking-tight @[13rem]:text-4xl",
            metric.value < 0 && "text-danger",
          )}
        >
          {format(metric)}
        </p>
      );
    },
    MetricLine: ({ props }) => {
      const { metricOf, labelOf, format } = useMetricPresenter();
      const metric = metricOf(props.metric);
      return (
        <p className="flex justify-between gap-2 text-muted-foreground text-sm">
          <span className="[overflow-wrap:anywhere]">{props.label ?? labelOf(props.metric)}</span>
          <span className={cn("tabular-nums", metric.value < 0 && "text-danger")}>
            {format(metric)}
          </span>
        </p>
      );
    },
    Text: ({ props }) => (
      <p
        className={cn(
          "text-sm [overflow-wrap:anywhere]",
          props.tone === "muted" && "text-muted-foreground",
        )}
      >
        {props.content}
      </p>
    ),
    Badge: ({ props }) => (
      <Badge variant="secondary" className={BADGE_TONE_CLASSES[props.tone ?? "default"]}>
        {props.text}
      </Badge>
    ),
    Table: ({ props }) => {
      const { rowsOf, formatAmount } = useMetricPresenter();
      const { date } = useI18n();
      const cycleLabel = (payCycleId: string) =>
        `${date(`${payCycleId.slice(0, 7)}-01`, { month: "short", year: "numeric" })} · ${payCycleId.slice(8)}`;
      return (
        <DataTable<DatasetRow>
          data={selectRows(rowsOf(props.dataset), props)}
          empty={<p className="p-3 text-muted-foreground text-sm">—</p>}
          columns={props.columns.map(
            ({ field, label, format }): ColumnDef<DataTableFeatures, DatasetRow> => ({
              id: field,
              header: label,
              meta: isMoney(format) ? { className: "text-right" } : undefined,
              cell: ({ row }) => {
                const value = row.original[field];
                if (format === "cycle" && typeof value === "string") return cycleLabel(value);
                if (!isMoney(format) || typeof value !== "number") return value ?? "—";
                return (
                  <span className={cn("tabular-nums", value < 0 && "text-danger")}>
                    {formatAmount(value)}
                  </span>
                );
              },
            }),
          )}
        />
      );
    },
  },
});

export function CustomWidgetContent({ spec, ...presenter }: MetricPresenter & { spec: unknown }) {
  const state = cardState(presenter.rowsOf, presenter.metricOf);
  return (
    <MetricPresenterContext.Provider value={presenter}>
      <JSONUIProvider key={JSON.stringify(state)} registry={registry} initialState={state}>
        <Renderer spec={spec as Spec} registry={registry} />
      </JSONUIProvider>
    </MetricPresenterContext.Provider>
  );
}
