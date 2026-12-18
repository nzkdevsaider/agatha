import { z } from "zod";
import { type CivilDate, type PayCycleId, getPayCycleForDate } from "../core/calendar";
import {
  DEFAULT_DASHBOARD_LAYOUT,
  type DashboardFacts,
  type DashboardLayout,
  DashboardLayoutSchema,
  type DashboardWidget,
  type DatasetEvaluation,
  METRIC_IDS,
  type MetricEvaluation,
  type MetricId,
  SECTION_CONTENT,
  type SECTION_IDS,
  evaluateDataset,
  evaluateMetric,
  titleIn,
} from "../core/dashboard";
import { notFound } from "../core/errors";
import { LOCALES, type Locale } from "../core/locales";
import { datasetsInSpec, metricsInSpec } from "../core/widget-catalog";
import { dashboard as enDashboard } from "../web/i18n/en/dashboard";
import { dashboard as esDashboard } from "../web/i18n/es/dashboard";
import type { QueryProjectionService } from "./query-projection-service";
import type { SettingsService } from "./settings-service";

const LAYOUT_KEY = "dashboard.layout";
const HISTORY_KEY = "dashboard.layoutHistory";
const HISTORY_LIMIT = 10;
const NET_WORTH_MAX_CYCLES = 48;

export type LayoutSource = "user" | "ai" | "default";

export interface LayoutVersion {
  layout: DashboardLayout;
  savedAt: string | null;
  source: LayoutSource;
}

const DEFAULT_VERSION: LayoutVersion = {
  layout: DEFAULT_DASHBOARD_LAYOUT,
  savedAt: null,
  source: "default",
};

const LayoutVersionSchema = z.object({
  layout: DashboardLayoutSchema,
  savedAt: z.string().nullable(),
  source: z.enum(["user", "ai", "default"]),
});

function parseVersion(raw: unknown): LayoutVersion | null {
  const version = LayoutVersionSchema.safeParse(raw);
  if (version.success) return version.data;
  const bareLayout = DashboardLayoutSchema.safeParse(raw);
  if (!bareLayout.success) return null;
  const isDefault = JSON.stringify(bareLayout.data) === JSON.stringify(DEFAULT_DASHBOARD_LAYOUT);
  return { layout: bareLayout.data, savedAt: null, source: isDefault ? "default" : "user" };
}

export interface DescribedWidget {
  id: string;
  kind: DashboardWidget["kind"];
  title: string;
  shownAs: string;
  verified: boolean;
  explanation: string;
}

type DashboardTextKey = keyof typeof enDashboard;

const SECTION_TITLE_KEYS: Record<(typeof SECTION_IDS)[number], DashboardTextKey> = {
  balances: "dashboard.balancesTitle",
  leaks: "dashboard.leaksTitle",
  forecast: "dashboard.forecastTitle",
};

function defaultNameKey(widget: Exclude<DashboardWidget, { kind: "custom" }>): DashboardTextKey {
  if (widget.kind === "metric") return `dashboard.metric.${widget.metric}`;
  if (widget.kind === "section") return SECTION_TITLE_KEYS[widget.section];
  return `dashboard.dataset.${widget.dataset}`;
}

const DEFAULT_NAMES: Record<Locale, Record<DashboardTextKey, string>> = {
  es: esDashboard,
  en: enDashboard,
};

export function widgetName(widget: DashboardWidget, locale: Locale): string {
  const title = titleIn(widget.title, locale);
  if (title) return title;
  if (widget.kind === "custom") return "";
  return DEFAULT_NAMES[locale][defaultNameKey(widget)];
}

function shownAs(widget: DashboardWidget): string {
  return [...new Set(LOCALES.map((locale) => widgetName(widget, locale)))].join(" / ");
}

function explainDataset(shownAs: string, dataset: DatasetEvaluation): string {
  return [
    `${shownAs} of dataset "${dataset.id}" (${dataset.rows.length} rows): ${dataset.description}. Sources: ${dataset.sources.join(", ")}`,
    ...dataset.fields.map(
      (field) => `${field.name}: ${field.description}${field.formula ? ` (${field.formula})` : ""}`,
    ),
  ].join("\n");
}

function explainMetric(metric: MetricEvaluation): string {
  return [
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
  ].join("\n");
}

export class DashboardService {
  constructor(
    private readonly queryService: QueryProjectionService,
    private readonly settingsService: SettingsService,
  ) {}

  getLayout(): { layout: DashboardLayout; canUndo: boolean } {
    return { layout: this.current().layout, canUndo: this.history().length > 0 };
  }

  getHistory(): { current: LayoutVersion; items: LayoutVersion[] } {
    return { current: this.current(), items: this.history() };
  }

  setLayout(input: unknown, source: Exclude<LayoutSource, "default"> = "user") {
    const layout = DashboardLayoutSchema.parse(input);
    this.settingsService.write(
      HISTORY_KEY,
      [this.current(), ...this.history()].slice(0, HISTORY_LIMIT),
    );
    this.settingsService.write(LAYOUT_KEY, {
      layout,
      savedAt: new Date().toISOString(),
      source,
    } satisfies LayoutVersion);
    return this.getLayout();
  }

  restore(index: number, source: Exclude<LayoutSource, "default"> = "user") {
    const version = this.history()[index];
    if (!version) throw notFound("LAYOUT_VERSION_NOT_FOUND", `No layout version at ${index}`);
    return this.setLayout(version.layout, source);
  }

  undo(): { layout: DashboardLayout; canUndo: boolean } {
    const [previous, ...rest] = this.history();
    if (!previous) throw notFound("NOTHING_TO_UNDO", "There is no previous dashboard layout");
    this.settingsService.write(HISTORY_KEY, rest);
    this.settingsService.write(LAYOUT_KEY, previous);
    return this.getLayout();
  }

  reset(source: Exclude<LayoutSource, "default"> = "user") {
    return this.setLayout(DEFAULT_DASHBOARD_LAYOUT, source);
  }

  facts(today: CivilDate, payCycleId: PayCycleId = getPayCycleForDate(today)): DashboardFacts {
    const cycle = this.queryService.getCycleSummary({ payCycleId, today, redactPii: false });
    const projection = this.queryService.getProjection({
      startCycleId: payCycleId,
      cyclesCount: 6,
      today,
    });
    const netWorthHistory = this.queryService.getNetWorthHistory({
      payCycleId,
      maxCycles: NET_WORTH_MAX_CYCLES,
    });
    return {
      ...cycle,
      forecast: projection.rows,
      netWorthHistory,
      spendingByCategory: this.queryService.getSpendingByCategory(payCycleId),
    };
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

  private describeWidget(widget: DashboardWidget, facts: DashboardFacts) {
    return { ...this.explainWidget(widget, facts), shownAs: shownAs(widget) };
  }

  private explainWidget(
    widget: DashboardWidget,
    facts: DashboardFacts,
  ): Omit<DescribedWidget, "shownAs"> {
    if (widget.kind === "custom") {
      const spec = widget.spec as { elements: Record<string, unknown> };
      const metrics = metricsInSpec(spec).map((id) => evaluateMetric(id, facts));
      const datasets = datasetsInSpec(spec).map((id) => evaluateDataset(id, facts));
      return {
        id: widget.id,
        kind: widget.kind,
        title: shownAs(widget),
        verified:
          metrics.every((metric) => metric.verified) &&
          datasets.every((dataset) => dataset.verified),
        explanation: [
          ...metrics.map(explainMetric),
          ...datasets.map((dataset) => explainDataset("Table", dataset)),
          `Spec: ${JSON.stringify(widget.spec)}`,
        ].join("\n"),
      };
    }
    if (widget.kind === "metric") {
      const metric = evaluateMetric(widget.metric, facts);
      return {
        id: widget.id,
        kind: widget.kind,
        title: widget.metric,
        verified: metric.verified,
        explanation: explainMetric(metric),
      };
    }
    if (widget.kind === "chart") {
      const dataset = evaluateDataset(widget.dataset, facts);
      return {
        id: widget.id,
        kind: widget.kind,
        title: widget.title ? shownAs(widget) : widget.dataset,
        verified: dataset.verified,
        explanation: [
          explainDataset("Vega-Lite chart", dataset),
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

  private current(): LayoutVersion {
    return parseVersion(this.settingsService.read(LAYOUT_KEY)) ?? DEFAULT_VERSION;
  }

  private history(): LayoutVersion[] {
    const raw = this.settingsService.read(HISTORY_KEY);
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((entry) => {
      const version = parseVersion(entry);
      return version ? [version] : [];
    });
  }
}
