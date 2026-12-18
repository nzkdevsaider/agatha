import { describe, expect, test } from "bun:test";
import { DashboardWidgetSchema } from "../../src/core/dashboard";
import { describeWidgetCatalog, metricsInSpec, widgetCatalog } from "../../src/core/widget-catalog";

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
      'child \\"ghost\\" which does not exist',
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

  test("describes every component briefly enough to send to the model", () => {
    const description = describeWidgetCatalog();
    for (const component of ["Stack", "MetricValue", "MetricLine", "Text", "Badge"]) {
      expect(description).toContain(component);
    }
    expect(description.length).toBeLessThan(1500);
  });
});
