import { type CivilDate, type PayCycleId, getPayCycleForDate } from "../core/calendar";
import {
  DEFAULT_DASHBOARD_LAYOUT,
  type DashboardFacts,
  type DashboardLayout,
  DashboardLayoutSchema,
  type DashboardWidget,
  type DatasetId,
  METRIC_IDS,
  type MetricEvaluation,
  type MetricId,
  evaluateDataset,
  evaluateMetric,
} from "../core/dashboard";
import { notFound } from "../core/errors";
import type { QueryProjectionService } from "./query-projection-service";
import type { SettingsService } from "./settings-service";

const LAYOUT_KEY = "dashboard.layout";
const HISTORY_KEY = "dashboard.layoutHistory";
const HISTORY_LIMIT = 10;

const SECTION_CONTENT: Record<
  "balances" | "leaks" | "forecast",
  { description: string; metrics: MetricId[]; datasets: DatasetId[] }
> = {
  balances: {
    description:
      "Balances list: main checking, savings, the carryover reserve while a rule applies, and each credit card debt",
    metrics: ["cash", "cardDebt"],
    datasets: ["accounts", "cards"],
  },
  leaks: {
    description: "Money leaks detected in this cycle, grouped by kind",
    metrics: ["leaks"],
    datasets: ["leaks"],
  },
  forecast: {
    description: "Table of the rolling forecast for the next six pay cycles",
    metrics: [],
    datasets: ["forecast"],
  },
};

export interface DescribedWidget {
  id: string;
  kind: DashboardWidget["kind"];
  title: string;
  verified: boolean;
  explanation: string;
}

export class DashboardService {
  constructor(
    private readonly queryService: QueryProjectionService,
    private readonly settingsService: SettingsService,
  ) {}

  getLayout(): { layout: DashboardLayout; canUndo: boolean } {
    const saved = DashboardLayoutSchema.safeParse(this.settingsService.read(LAYOUT_KEY));
    return {
      layout: saved.success ? saved.data : DEFAULT_DASHBOARD_LAYOUT,
      canUndo: this.history().length > 0,
    };
  }

  setLayout(input: unknown): { layout: DashboardLayout; canUndo: boolean } {
    const layout = DashboardLayoutSchema.parse(input);
    const previous = this.getLayout().layout;
    this.settingsService.write(HISTORY_KEY, [previous, ...this.history()].slice(0, HISTORY_LIMIT));
    this.settingsService.write(LAYOUT_KEY, layout);
    return this.getLayout();
  }

  undo(): { layout: DashboardLayout; canUndo: boolean } {
    const [previous, ...rest] = this.history();
    if (!previous) throw notFound("NOTHING_TO_UNDO", "There is no previous dashboard layout");
    this.settingsService.write(HISTORY_KEY, rest);
    this.settingsService.write(LAYOUT_KEY, previous);
    return this.getLayout();
  }

  reset(): { layout: DashboardLayout; canUndo: boolean } {
    return this.setLayout(DEFAULT_DASHBOARD_LAYOUT);
  }

  facts(today: CivilDate, payCycleId: PayCycleId = getPayCycleForDate(today)): DashboardFacts {
    const cycle = this.queryService.getCycleSummary({ payCycleId, today, redactPii: false });
    const projection = this.queryService.getProjection({
      startCycleId: payCycleId,
      cyclesCount: 6,
      today,
    });
    return { ...cycle, forecast: projection.rows };
  }

  metrics(facts: DashboardFacts): Record<MetricId, MetricEvaluation> {
    return Object.fromEntries(METRIC_IDS.map((id) => [id, evaluateMetric(id, facts)])) as Record<
      MetricId,
      MetricEvaluation
    >;
  }

  describe(today: CivilDate) {
    const facts = this.facts(today);
    const { layout } = this.getLayout();
    return {
      today,
      widgets: layout.widgets.map((widget) => this.describeWidget(widget, facts)),
    };
  }

  private describeWidget(widget: DashboardWidget, facts: DashboardFacts): DescribedWidget {
    if (widget.kind === "metric") {
      const metric = evaluateMetric(widget.metric, facts);
      return {
        id: widget.id,
        kind: widget.kind,
        title: widget.metric,
        verified: metric.verified,
        explanation: [
          metric.text,
          metric.description,
          ...metric.terms.map(
            (term) =>
              `${term.symbol}: ${term.description}. Sources: ${term.sources.join(", ")}${
                term.items
                  ? `. Items: ${term.items.map((item) => `${item.label} ${item.value / 100}`).join("; ")}`
                  : ""
              }`,
          ),
        ].join("\n"),
      };
    }
    if (widget.kind === "chart") {
      const dataset = evaluateDataset(widget.dataset, facts);
      return {
        id: widget.id,
        kind: widget.kind,
        title: widget.title ?? widget.dataset,
        verified: dataset.verified,
        explanation: [
          `Vega-Lite chart of dataset "${dataset.id}" (${dataset.rows.length} rows): ${dataset.description}. Sources: ${dataset.sources.join(", ")}`,
          ...dataset.fields.map(
            (field) =>
              `${field.name}: ${field.description}${field.formula ? ` (${field.formula})` : ""}`,
          ),
          `Spec: ${JSON.stringify(widget.spec)}`,
        ].join("\n"),
      };
    }
    const content = SECTION_CONTENT[widget.section];
    const metrics = content.metrics.map((id) => evaluateMetric(id, facts));
    const datasets = content.datasets.map((id) => evaluateDataset(id, facts));
    return {
      id: widget.id,
      kind: widget.kind,
      title: widget.section,
      verified: metrics.every((metric) => metric.verified) && datasets.every((d) => d.verified),
      explanation: [
        content.description,
        ...metrics.map((metric) => `${metric.text} (${metric.description})`),
        ...datasets.map(
          (dataset) =>
            `Dataset ${dataset.id}: ${dataset.description}. Sources: ${dataset.sources.join(", ")}`,
        ),
      ].join("\n"),
    };
  }

  private history(): DashboardLayout[] {
    const raw = this.settingsService.read(HISTORY_KEY);
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((entry) => {
      const parsed = DashboardLayoutSchema.safeParse(entry);
      return parsed.success ? [parsed.data] : [];
    });
  }
}
