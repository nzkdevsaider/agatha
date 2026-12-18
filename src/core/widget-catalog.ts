import { defineCatalog } from "@json-render/core";
import { schema } from "@json-render/react/schema";
import { z } from "zod";
import { METRIC_IDS, type MetricId } from "./dashboard";

const MetricIdSchema = z.enum(METRIC_IDS);

const COMPONENTS = {
  Stack: {
    props: z.object({ gap: z.enum(["sm", "md"]).nullable() }),
    slots: ["default"],
    description: "Vertical stack of its children. gap: sm or md.",
  },
  MetricValue: {
    props: z.object({ metric: MetricIdSchema }),
    description: "The large headline value of one metric.",
  },
  MetricLine: {
    props: z.object({
      metric: MetricIdSchema,
      label: z.string().trim().min(1).max(40).nullable(),
    }),
    description:
      "A small secondary line: label, then the metric value. label null uses the metric name.",
  },
  Text: {
    props: z.object({
      content: z.string().trim().min(1).max(120),
      tone: z.enum(["default", "muted"]).nullable(),
    }),
    description: "A short sentence of plain text.",
  },
  Badge: {
    props: z.object({
      text: z.string().trim().min(1).max(30),
      tone: z.enum(["default", "warning", "danger"]).nullable(),
    }),
    description: "A small status badge.",
  },
};

export const widgetCatalog = defineCatalog(schema, { components: COMPONENTS, actions: {} });

export const WIDGET_COMPONENT_NAMES = Object.keys(COMPONENTS) as Array<keyof typeof COMPONENTS>;

export function describeWidgetCatalog(): string {
  const components = WIDGET_COMPONENT_NAMES.map(
    (name) => `${name}: ${COMPONENTS[name].description}`,
  ).join("\n");
  return [
    'A custom card is a spec {"root": key, "elements": {key: {"type", "props", "children": [keys]}}}.',
    "Every prop must be present; use null for an empty optional prop. Only Stack has children.",
    `metric is one of: ${METRIC_IDS.join(", ")}.`,
    components,
  ].join("\n");
}

export function metricsInSpec(spec: { elements: Record<string, unknown> }): MetricId[] {
  const found = new Set<MetricId>();
  for (const element of Object.values(spec.elements)) {
    const metric = (element as { props?: { metric?: unknown } }).props?.metric;
    if (MetricIdSchema.safeParse(metric).success) found.add(metric as MetricId);
  }
  return [...found];
}
