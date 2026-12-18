import { type Spec, defineCatalog, validateSpec } from "@json-render/core";
import { schema } from "@json-render/react/schema";
import { z } from "zod";
import { DATASET_IDS, type DatasetId, METRIC_IDS, type MetricId } from "./metric-ids";

const MetricIdSchema = z.enum(METRIC_IDS);
const DatasetIdSchema = z.enum(DATASET_IDS);

const TableColumnSchema = z
  .object({
    field: z.string().regex(/^[A-Za-z]{1,30}$/, "Use a field name of the dataset"),
    label: z.string().trim().min(1).max(30),
    format: z.enum(["text", "usd", "cycle"]).nullable(),
  })
  .strict();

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
  Table: {
    props: z.object({
      dataset: DatasetIdSchema,
      columns: z.array(TableColumnSchema).min(1).max(5),
    }),
    description:
      "A table with every row of one dataset (see datasets in describe_dashboard). columns: field (a field of that dataset), label (header in the user's language), format usd for money fields, cycle for pay cycle ids (shown as month and Q15/Q30), text otherwise. To show only some rows, pick the dataset that already holds them (for example unpaidObligations or previousUnpaidObligations); a card can stack a Text heading and a Table per group. Use it for lists such as accounts with their balances, cards or obligations.",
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
    'Any element can have "visible": a list of conditions on how many rows a dataset has, all of which must hold: {"$state": "/rows/<dataset id>", "eq": 0} while it is empty, {"$state": "/rows/<dataset id>", "gt": 0} while it has rows. Example: hide a Table while its dataset is empty, or show a Text only when two datasets are both empty. Without visible the element always shows.',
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

export function datasetsInSpec(spec: { elements: Record<string, unknown> }): DatasetId[] {
  const found = new Set<DatasetId>();
  for (const element of Object.values(spec.elements)) {
    const { type, props } = element as { type?: unknown; props?: { dataset?: unknown } };
    if (type === "Table" && DatasetIdSchema.safeParse(props?.dataset).success) {
      found.add(props?.dataset as DatasetId);
    }
  }
  return [...found];
}

const MAX_SPEC_LENGTH = 10_000;
const MAX_ELEMENTS = 20;
const MAX_STACK_CHILDREN = 12;
const ElementKeySchema = z
  .string()
  .regex(/^[a-z0-9-]{1,40}$/, "Use 1-40 lowercase letters, digits or dashes");

const ROW_COUNT_PATH = new RegExp(`^/rows/(${DATASET_IDS.join("|")})$`);
const RowCountPathSchema = z.string().regex(ROW_COUNT_PATH, "Use /rows/<dataset id>");

const RowCountConditionSchema = z.union([
  z.object({ $state: RowCountPathSchema, eq: z.number().int().min(0) }).strict(),
  z.object({ $state: RowCountPathSchema, gt: z.number().int().min(0) }).strict(),
]);

export function rowCountState(
  datasets: readonly DatasetId[],
  rowsOf: (dataset: DatasetId) => readonly unknown[],
): { rows: Record<string, number> } {
  return { rows: Object.fromEntries(datasets.map((id) => [id, rowsOf(id).length])) };
}

function elementSchema<Name extends keyof typeof COMPONENTS>(name: Name) {
  return z
    .object({
      type: z.literal(name),
      props: COMPONENTS[name].props.strict(),
      children: z.array(ElementKeySchema).max(name === "Stack" ? MAX_STACK_CHILDREN : 0),
      visible: z.array(RowCountConditionSchema).min(1).max(4).optional(),
    })
    .strict();
}

const ElementSchema = z.discriminatedUnion("type", [
  elementSchema("Stack"),
  elementSchema("MetricValue"),
  elementSchema("MetricLine"),
  elementSchema("Text"),
  elementSchema("Badge"),
  elementSchema("Table"),
]);

const WidgetSpecSchema = z
  .object({
    root: ElementKeySchema,
    elements: z
      .record(ElementKeySchema, ElementSchema)
      .refine((elements) => Object.keys(elements).length <= MAX_ELEMENTS, {
        message: `Use at most ${MAX_ELEMENTS} elements`,
      }),
  })
  .strict();

export interface WidgetSpecIssue {
  path: PropertyKey[];
  message: string;
}

function findTreeIssues({ root, elements }: z.infer<typeof WidgetSpecSchema>): WidgetSpecIssue[] {
  if (!Object.hasOwn(elements, root)) {
    return [{ path: ["root"], message: `Root element "${root}" not found in elements` }];
  }
  const parentOf = new Map<string, string>();
  for (const [key, element] of Object.entries(elements)) {
    for (const child of element.children) {
      const path = ["elements", key, "children"];
      if (!Object.hasOwn(elements, child)) {
        return [{ path, message: `Child "${child}" does not exist in elements` }];
      }
      if (child === root || parentOf.has(child)) {
        return [
          { path, message: `"${child}" must have exactly one parent and cannot be the root` },
        ];
      }
      parentOf.set(child, key);
    }
  }
  const reached = new Set<string>();
  const pending = [root];
  for (let key = pending.pop(); key !== undefined; key = pending.pop()) {
    reached.add(key);
    pending.push(...(elements[key]?.children ?? []));
  }
  const unreachable = Object.keys(elements).filter((key) => !reached.has(key));
  return unreachable.length > 0
    ? [{ path: ["elements"], message: `Not reachable from the root: ${unreachable.join(", ")}` }]
    : [];
}

export function findWidgetSpecIssues(spec: unknown): WidgetSpecIssue[] {
  if (JSON.stringify(spec).length > MAX_SPEC_LENGTH) {
    return [{ path: [], message: "Spec is too large" }];
  }
  const parsed = WidgetSpecSchema.safeParse(spec);
  if (!parsed.success) {
    return parsed.error.issues.map((issue) => ({ path: issue.path, message: issue.message }));
  }
  const treeIssues = findTreeIssues(parsed.data);
  if (treeIssues.length > 0) return treeIssues;
  return validateSpec(spec as Spec)
    .issues.filter((issue) => issue.severity === "error")
    .map((issue) => ({
      path: issue.elementKey ? ["elements", issue.elementKey] : [],
      message: issue.message,
    }));
}
