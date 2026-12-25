import { type Spec, defineCatalog, validateSpec } from "@json-render/core";
import { schema } from "@json-render/react/schema";
import { z } from "zod";
import { DATASET_IDS, type DatasetId, METRIC_IDS, type MetricId } from "./metric-ids";

const MetricIdSchema = z.enum(METRIC_IDS);

export const COMPARISON_OPS = ["eq", "neq", "gt", "gte", "lt", "lte"] as const;

export type ComparisonOp = (typeof COMPARISON_OPS)[number];

const FieldNameSchema = z.string().regex(/^[A-Za-z]{1,30}$/, "Use a field name of the dataset");

const TableFilterSchema = z
  .object({
    field: FieldNameSchema,
    op: z.enum(COMPARISON_OPS),
    value: z.union([z.string().max(60), z.number(), z.null()]),
  })
  .strict();

const TableSortSchema = z
  .object({ field: FieldNameSchema, direction: z.enum(["asc", "desc"]) })
  .strict();
const DatasetIdSchema = z.enum(DATASET_IDS);

const TableColumnSchema = z
  .object({
    field: z.string().regex(/^[A-Za-z]{1,30}$/, "Use a field name of the dataset"),
    label: z.string().trim().min(1).max(30),
    format: z.enum(["text", "money", "usd", "cycle"]).nullable(),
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
      filter: z.array(TableFilterSchema).min(1).max(4).nullable().optional(),
      sort: TableSortSchema.nullable().optional(),
      limit: z.number().int().min(1).max(50).nullable().optional(),
    }),
    description:
      "A table with the rows of one dataset (see datasets in describe_dashboard). columns: field, label (user's language), format money (money), cycle (pay cycle id) or text. Optional: filter [{field, op, value}] keeps rows matching all (same ops; dates as YYYY-MM-DD text), sort {field, direction asc|desc}, limit; null when unused. Use it for lists (accounts, cards, obligations).",
  },
};

export const CUSTOM_CARD_EXAMPLE = {
  request: "List what I still owe this cycle and earlier; when nothing is owed, show a message",
  spec: {
    root: "body",
    elements: {
      body: { type: "Stack", props: { gap: "md" }, children: ["current", "earlier", "all-paid"] },
      current: {
        type: "Table",
        props: {
          dataset: "unpaidObligations",
          columns: [
            { field: "name", label: "Obligation", format: "text" },
            { field: "amount", label: "To pay", format: "money" },
            { field: "daysUntilOverdue", label: "Days left", format: "text" },
          ],
          filter: null,
          sort: { field: "daysUntilOverdue", direction: "asc" },
          limit: null,
        },
        children: [],
        visible: { $state: "/rows/unpaidObligations" },
      },
      earlier: {
        type: "Table",
        props: {
          dataset: "previousUnpaidObligations",
          columns: [
            { field: "cycle", label: "Cycle", format: "cycle" },
            { field: "name", label: "Obligation", format: "text" },
            { field: "amount", label: "To pay", format: "money" },
          ],
          filter: null,
          sort: null,
          limit: null,
        },
        children: [],
        visible: { $state: "/rows/previousUnpaidObligations" },
      },
      "all-paid": {
        type: "Text",
        props: { content: "Everything is paid", tone: "muted" },
        children: [],
        visible: [
          { $state: "/rows/unpaidObligations", not: true },
          { $state: "/rows/previousUnpaidObligations", not: true },
        ],
      },
    },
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
    "Every prop must be present; use null for an empty optional prop. Only Stack lists child keys; every other element has children [].",
    `Optional "visible" on any element: one condition or a list of 1-4 that must all hold. {"$state": path} is true when the value is not 0, {"$state": path, "not": true} when it is 0, or compare: {"$state": path, op: number}, op one of ${COMPARISON_OPS.join(", ")}. Paths: /rows/<dataset> (row count), /metrics/<metric> (money in whole currency units). See customCardExample in describe_dashboard.`,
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

const STATE_PATH = new RegExp(
  `^/(rows/(${DATASET_IDS.join("|")})|metrics/(${METRIC_IDS.join("|")}))$`,
);
const StatePathSchema = z
  .string()
  .regex(STATE_PATH, "Use /rows/<dataset id> or /metrics/<metric id>");

const CONDITION_SHAPE = `Use {"$state": path} (true when the row count or metric is not 0), add "not": true to invert it, or compare with one of ${COMPARISON_OPS.join(", ")} and a number, e.g. {"$state": "/rows/unpaidObligations", "gt": 0}`;

const ConditionSchema = z
  .record(z.string(), z.unknown())
  .refine(
    (condition) => {
      const ops = Object.keys(condition).filter((key) => key !== "$state" && key !== "not");
      const validOp =
        ops.length === 0 ||
        (ops.length === 1 &&
          COMPARISON_OPS.includes(ops[0] as ComparisonOp) &&
          typeof condition[ops[0] as string] === "number");
      return validOp && (condition.not === undefined || condition.not === true);
    },
    { message: CONDITION_SHAPE },
  )
  .and(z.object({ $state: StatePathSchema }));

const VisibleSchema = z.union([ConditionSchema, z.array(ConditionSchema).min(1).max(4)]);

export type CardState = {
  rows: Record<string, number>;
  metrics: Record<string, number>;
};

export function cardState(
  rowsOf: (dataset: DatasetId) => readonly unknown[],
  metricOf: (metric: MetricId) => { value: number; unit: string },
): CardState {
  return {
    rows: Object.fromEntries(DATASET_IDS.map((id) => [id, rowsOf(id).length])),
    metrics: Object.fromEntries(
      METRIC_IDS.map((id) => {
        const metric = metricOf(id);
        return [id, metric.unit === "money" ? metric.value / 100 : metric.value];
      }),
    ),
  };
}

function elementSchema<Name extends keyof typeof COMPONENTS>(name: Name) {
  return z
    .object({
      type: z.literal(name),
      props: COMPONENTS[name].props.strict(),
      children: z.array(ElementKeySchema).max(name === "Stack" ? MAX_STACK_CHILDREN : 0),
      visible: VisibleSchema.optional(),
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
