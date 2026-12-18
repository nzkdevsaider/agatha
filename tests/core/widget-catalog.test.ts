import { describe, expect, test } from "bun:test";
import { DashboardWidgetSchema } from "../../src/core/dashboard";
import {
  CUSTOM_CARD_EXAMPLE,
  datasetsInSpec,
  describeWidgetCatalog,
  findWidgetSpecIssues,
  metricsInSpec,
  widgetCatalog,
} from "../../src/core/widget-catalog";

const freeCashSpec = {
  root: "stack",
  elements: {
    stack: { type: "Stack", props: { gap: "sm" }, children: ["value", "owed", "days"] },
    value: { type: "MetricValue", props: { metric: "freeCash" }, children: [] },
    owed: {
      type: "MetricLine",
      props: { metric: "unpaidCommitted", label: "En obligaciones" },
      children: [],
    },
    days: { type: "MetricLine", props: { metric: "remainingDays", label: null }, children: [] },
  },
};

function withElement(key: string, element: unknown) {
  return { ...freeCashSpec, elements: { ...freeCashSpec.elements, [key]: element } };
}

describe("widget catalog", () => {
  test("accepts a card built from catalog components bound to metrics", () => {
    expect(widgetCatalog.validate(freeCashSpec).success).toBe(true);
  });

  test("an element can be shown only while datasets have or lack rows, and nothing else", () => {
    const gated = (visible: unknown) =>
      findWidgetSpecIssues(
        withElement("days", {
          type: "Text",
          props: { content: "Sin fugas por el momento", tone: "muted" },
          children: [],
          visible,
        }),
      );

    expect(
      gated([
        { $state: "/rows/unpaidObligations", eq: 0 },
        { $state: "/rows/previousUnpaidObligations", eq: 0 },
      ]),
    ).toEqual([]);
    expect(gated([{ $state: "/rows/unpaidObligations", gt: 0 }])).toEqual([]);
    expect(gated([{ $state: "/secrets/token", eq: 0 }])).not.toEqual([]);
    expect(gated({ $or: [{ $state: "/rows/leaks", eq: 0 }] })).not.toEqual([]);
  });

  test("an element can also depend on a metric value with any comparison, one comparison per condition", () => {
    const gated = (visible: unknown) =>
      findWidgetSpecIssues(
        withElement("days", {
          type: "Badge",
          props: { text: "En rojo", tone: "danger" },
          children: [],
          visible,
        }),
      );

    for (const op of ["eq", "neq", "gt", "gte", "lt", "lte"]) {
      expect(gated([{ $state: "/metrics/freeCash", [op]: 0 }])).toEqual([]);
    }
    expect(gated([{ $state: "/rows/leaks", gte: 2 }])).toEqual([]);
    expect(gated([{ $state: "/metrics/freeCash", lt: 0, gt: -5 }])).not.toEqual([]);
    expect(gated([{ $state: "/metrics/notAMetric", lt: 0 }])).not.toEqual([]);
  });

  test("a table can filter, sort and limit its rows by fields of its dataset", () => {
    const table = (props: Record<string, unknown>) =>
      DashboardWidgetSchema.safeParse({
        id: "pending",
        kind: "custom",
        title: "Pendientes",
        spec: {
          root: "t",
          elements: {
            t: {
              type: "Table",
              props: {
                dataset: "obligations",
                columns: [{ field: "name", label: "Nombre", format: "text" }],
                ...props,
              },
              children: [],
            },
          },
        },
      }).success;

    expect(table({})).toBe(true);
    expect(
      table({
        filter: [{ field: "status", op: "neq", value: "PaidWithProof" }],
        sort: { field: "amount", direction: "desc" },
        limit: 5,
      }),
    ).toBe(true);
    expect(table({ filter: [{ field: "nope", op: "eq", value: 1 }] })).toBe(false);
    expect(table({ sort: { field: "nope", direction: "asc" } })).toBe(false);
    expect(table({ filter: [{ field: "status", op: "like", value: "x" }] })).toBe(false);
  });

  test("the custom card example handed to the chat is a valid card", () => {
    expect(
      DashboardWidgetSchema.safeParse({
        id: "owed",
        kind: "custom",
        title: "Owed",
        spec: CUSTOM_CARD_EXAMPLE.spec,
      }).success,
    ).toBe(true);
  });

  test("a malformed visible condition is rejected with the shape it must have", () => {
    for (const condition of [
      { $state: "/rows/unpaidObligations", eq: "0" },
      { $state: "/rows/unpaidObligations", op: "eq", value: 0 },
      { $state: "/rows/unpaidObligations", eq: 0, gt: 1 },
    ]) {
      const result = DashboardWidgetSchema.safeParse({
        id: "card",
        kind: "custom",
        title: "Card",
        spec: {
          root: "t",
          elements: {
            t: {
              type: "Text",
              props: { content: "a", tone: null },
              children: [],
              visible: [condition],
            },
          },
        },
      });
      expect(result.success).toBe(false);
      expect(JSON.stringify(result.error?.issues)).toContain(
        "compare with one of eq, neq, gt, gte, lt, lte and a number",
      );
    }
  });

  test("rejects a metric outside the catalog", () => {
    const spec = withElement("value", {
      type: "MetricValue",
      props: { metric: "rent" },
      children: [],
    });
    expect(widgetCatalog.validate(spec).success).toBe(false);
  });

  test("rejects a component outside the catalog", () => {
    const spec = withElement("value", { type: "Iframe", props: {}, children: [] });
    expect(widgetCatalog.validate(spec).success).toBe(false);
  });

  test("rejects a label longer than a card line", () => {
    const spec = withElement("owed", {
      type: "MetricLine",
      props: { metric: "unpaidCommitted", label: "x".repeat(41) },
      children: [],
    });
    expect(widgetCatalog.validate(spec).success).toBe(false);
  });

  test("lists the metrics a card shows, once each, in order", () => {
    const spec = withElement("again", {
      type: "MetricLine",
      props: { metric: "freeCash", label: null },
      children: [],
    });
    expect(metricsInSpec(spec)).toEqual(["freeCash", "unpaidCommitted", "remainingDays"]);
  });

  test("a custom dashboard widget needs a title and a spec the catalog accepts", () => {
    const widget = { id: "free-cash", kind: "custom", title: "Efectivo libre", spec: freeCashSpec };
    expect(DashboardWidgetSchema.safeParse(widget).success).toBe(true);
    expect(DashboardWidgetSchema.safeParse({ ...widget, title: undefined }).success).toBe(false);
    const unknownMetric = withElement("value", {
      type: "MetricValue",
      props: { metric: "rent" },
      children: [],
    });
    const rejected = DashboardWidgetSchema.safeParse({ ...widget, spec: unknownMetric });
    expect(rejected.success).toBe(false);
    expect(rejected.error?.issues.map((issue) => issue.path.join("."))).toContain(
      "spec.elements.value.props.metric",
    );
  });

  test("a custom widget rejects children that do not exist and state bindings in props", () => {
    const widget = { id: "free-cash", kind: "custom", title: "Efectivo libre" };
    const missingChild = withElement("stack", {
      type: "Stack",
      props: { gap: null },
      children: ["value", "ghost"],
    });
    const orphan = DashboardWidgetSchema.safeParse({ ...widget, spec: missingChild });
    expect(JSON.stringify(orphan.error?.issues)).toContain(
      'Child \\"ghost\\" does not exist in elements',
    );
    const bound = withElement("value", {
      type: "MetricValue",
      props: { metric: { $state: "/metric" } },
      children: [],
    });
    const binding = DashboardWidgetSchema.safeParse({ ...widget, spec: bound });
    expect(binding.error?.issues.map((issue) => issue.path.join("."))).toContain(
      "spec.elements.value.props.metric",
    );
  });

  test("a custom spec must be a tree: no cycles, no shared children, nothing unreachable", () => {
    const stack = (children: string[]) => ({ type: "Stack", props: { gap: null }, children });
    const value = { type: "MetricValue", props: { metric: "freeCash" }, children: [] };
    const invalidSpecs = {
      selfCycle: { root: "a", elements: { a: stack(["a"]) } },
      mutualCycle: { root: "a", elements: { a: stack(["b"]), b: stack(["a"]) } },
      duplicateChild: { root: "a", elements: { a: stack(["v", "v"]), v: value } },
      sharedChild: {
        root: "a",
        elements: { a: stack(["b", "c"]), b: stack(["v"]), c: stack(["v"]), v: value },
      },
      orphan: { root: "a", elements: { a: stack(["v"]), v: value, lost: value } },
      inheritedKey: { root: "a", elements: { a: stack(["constructor"]) } },
    };
    for (const [name, spec] of Object.entries(invalidSpecs)) {
      expect({ name, issues: findWidgetSpecIssues(spec).length > 0 }).toEqual({
        name,
        issues: true,
      });
    }
    expect(findWidgetSpecIssues(freeCashSpec)).toEqual([]);
  });

  test("a table card lists a dataset with columns that must be fields of that dataset", () => {
    const tableSpec = (columns: unknown, dataset = "accounts") => ({
      root: "table",
      elements: {
        table: { type: "Table", props: { dataset, columns }, children: [] },
      },
    });
    const widget = (spec: unknown) =>
      DashboardWidgetSchema.safeParse({
        id: "balances-table",
        kind: "custom",
        title: "Saldos",
        spec,
      });
    const accounts = [
      { field: "name", label: "Cuenta", format: "text" },
      { field: "balance", label: "Saldo", format: "usd" },
    ];

    expect(widget(tableSpec(accounts)).success).toBe(true);
    expect(datasetsInSpec(tableSpec(accounts))).toEqual(["accounts"]);
    const unknownField = widget(tableSpec([{ field: "debt", label: "Deuda", format: "usd" }]));
    expect(JSON.stringify(unknownField.error?.issues)).toContain(
      'Field \\"debt\\" is not in dataset \\"accounts\\"',
    );
    expect(widget(tableSpec(accounts, "salaries")).success).toBe(false);
    expect(widget(tableSpec([])).success).toBe(false);
    expect(
      widget(tableSpec([{ field: "name", label: "Cuenta", format: "text", extra: 1 }])).success,
    ).toBe(false);
  });

  test("describes every component briefly enough to send to the model", () => {
    const description = describeWidgetCatalog();
    for (const component of ["Stack", "MetricValue", "MetricLine", "Text", "Badge"]) {
      expect(description).toContain(component);
    }
    expect(description.length).toBeLessThan(1500);
  });
});
