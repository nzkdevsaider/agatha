import { describe, expect, test } from "bun:test";
import {
  DEFAULT_DASHBOARD_LAYOUT,
  type DashboardLayout,
  DashboardLayoutSchema,
  arrangeWidgets,
  idealSize,
  placeWidget,
  removeWidget,
  renameWidget,
  resizeWidget,
  restoreWidget,
  widgetRows,
  widgetSpan,
} from "../../src/core/dashboard";

const layout: DashboardLayout = DashboardLayoutSchema.parse({
  widgets: [
    { id: "free-cash", kind: "metric", metric: "freeCash", span: 6 },
    { id: "committed", kind: "metric", metric: "committed", span: 12, rows: 3 },
    {
      id: "pie",
      kind: "chart",
      dataset: "obligations",
      span: 12,
      spec: { mark: "arc", encoding: { theta: { field: "amount", type: "quantitative" } } },
    },
    { id: "balances", kind: "section", section: "balances", span: 4 },
    { id: "forecast", kind: "section", section: "forecast", span: 6 },
  ],
});

describe("dashboard ideal sizes", () => {
  test("gives each kind of content its ideal columns and rows", () => {
    expect(layout.widgets.map((widget) => [widget.id, idealSize(widget)])).toEqual([
      ["free-cash", { span: 4, rows: 1 }],
      ["committed", { span: 4, rows: 1 }],
      ["pie", { span: 6, rows: 2 }],
      ["balances", { span: 6, rows: 2 }],
      ["forecast", { span: 12, rows: 2 }],
    ]);
  });

  test("uses the saved rows and falls back to the ideal rows", () => {
    expect(layout.widgets.slice(0, 2).map(widgetRows)).toEqual([1, 3]);
  });

  test("leaves sizes automatic when they are omitted", () => {
    const parsed = DashboardLayoutSchema.parse({
      widgets: [{ id: "new-chart", kind: "chart", dataset: "obligations", spec: { mark: "bar" } }],
    });
    const [chart] = parsed.widgets;
    expect(chart).not.toHaveProperty("span");
    expect(chart).not.toHaveProperty("rows");
    expect(parsed.widgets.map((widget) => [widgetSpan(widget), widgetRows(widget)])).toEqual([
      [6, 2],
    ]);
  });

  test("uses the saved span and falls back to the ideal span", () => {
    expect(layout.widgets.map(widgetSpan)).toEqual([6, 12, 12, 4, 6]);
  });

  test("ships the default layout with automatic sizes", () => {
    for (const widget of DEFAULT_DASHBOARD_LAYOUT.widgets) {
      expect(widget).not.toHaveProperty("span");
      expect(widget).not.toHaveProperty("rows");
    }
  });

  test("rejects rows outside 1 to 6", () => {
    const tooTall = { widgets: [{ ...layout.widgets.at(0), rows: 7 }] };
    expect(DashboardLayoutSchema.safeParse(tooTall).success).toBe(false);
  });
});

const auto = (widgets: unknown[]) => DashboardLayoutSchema.parse({ widgets });
const metric = (id: string) => ({ id, kind: "metric", metric: "freeCash" });
const section = (id: string, name: string) => ({ id, kind: "section", section: name });
const cells = (next: DashboardLayout) =>
  arrangeWidgets(next.widgets).map(({ id, x, y, w, h }) => `${id}@${x},${y} ${w}x${h}`);

describe("dashboard grid placement", () => {
  test("packs widgets without a position into the first free cells, filling holes", () => {
    const packed = auto([
      metric("a"),
      metric("b"),
      section("forecast", "forecast"),
      metric("c"),
      section("leaks", "leaks"),
      metric("d"),
    ]);
    expect(cells(packed)).toEqual([
      "a@0,0 4x1",
      "b@4,0 4x1",
      "forecast@0,1 12x2",
      "c@8,0 4x1",
      "leaks@0,3 6x2",
      "d@6,3 4x1",
    ]);
  });

  test("keeps saved positions and pulls widgets up into empty space above them", () => {
    const floating = auto([
      { ...metric("a"), x: 0, y: 0 },
      { ...metric("b"), x: 8, y: 5 },
    ]);
    expect(cells(floating)).toEqual(["a@0,0 4x1", "b@8,0 4x1"]);
  });

  test("places a widget on a cell, moves the widgets it covers to the nearest free cells and stores every position", () => {
    const start = auto([
      { ...metric("a"), x: 0, y: 0 },
      { ...metric("b"), x: 4, y: 0 },
      { ...section("leaks", "leaks"), x: 0, y: 1 },
    ]);
    const moved = placeWidget(start, "leaks", { x: 2, y: 0 });
    expect(cells(moved)).toEqual(["a@8,0 4x1", "b@8,1 4x1", "leaks@2,0 6x2"]);
    expect(moved.widgets.map(({ id, x, y }) => [id, x, y])).toEqual([
      ["a", 8, 0],
      ["b", 8, 1],
      ["leaks", 2, 0],
    ]);
  });

  test("clamps the target cell so the widget stays inside the 12 columns", () => {
    const start = auto([metric("a"), metric("b")]);
    expect(cells(placeWidget(start, "a", { x: 11, y: -3 }))).toEqual(["a@8,0 4x1", "b@4,0 4x1"]);
  });

  test("resizes one widget, clamps to 1-12 columns and 1-6 rows and moves neighbours to free cells", () => {
    const start = auto([
      { ...metric("a"), x: 0, y: 0 },
      { ...metric("b"), x: 4, y: 0 },
    ]);
    const wider = resizeWidget(start, "a", { span: 8, rows: 2 });
    expect(cells(wider)).toEqual(["a@0,0 8x2", "b@8,0 4x1"]);
    expect(wider.widgets.map(({ id, span, rows }) => [id, span, rows])).toEqual([
      ["a", 8, 2],
      ["b", undefined, undefined],
    ]);
    expect(cells(resizeWidget(start, "b", { span: 20, rows: 0 }))).toEqual([
      "a@0,1 4x1",
      "b@0,0 12x1",
    ]);
    expect(resizeWidget(start, "b", { span: -3, rows: 9 }).widgets[1]).toMatchObject({
      span: 1,
      rows: 6,
    });
  });

  test("never makes a widget narrower than the minimum span for the screen", () => {
    const start = auto([
      { ...metric("a"), span: 1, x: 0, y: 0 },
      { ...metric("b"), x: 4, y: 0 },
    ]);
    expect(arrangeWidgets(start.widgets, { minSpan: 3 }).map(({ id, w }) => [id, w])).toEqual([
      ["a", 3],
      ["b", 4],
    ]);
    const narrowed = resizeWidget(start, "b", { span: 1, rows: 1 }, 3);
    expect(narrowed.widgets[1]).toMatchObject({ span: 3, rows: 1 });
    expect(cells(placeWidget(start, "a", { x: 11, y: 0 }, 3))).toEqual(["a@9,0 1x1", "b@4,0 4x1"]);
  });

  test("rejects positions outside the grid", () => {
    expect(DashboardLayoutSchema.safeParse({ widgets: [{ ...metric("a"), x: 12 }] }).success).toBe(
      false,
    );
    expect(DashboardLayoutSchema.safeParse({ widgets: [{ ...metric("a"), y: -1 }] }).success).toBe(
      false,
    );
  });
});

describe("removing and restoring a widget while editing", () => {
  const widgets: DashboardLayout["widgets"] = [
    { id: "a", kind: "metric", metric: "freeCash", x: 0, y: 0 },
    { id: "b", kind: "metric", metric: "committed", x: 4, y: 0 },
    { id: "c", kind: "section", section: "balances", x: 0, y: 1 },
  ];

  test("removing drops only that widget and keeps the rest untouched", () => {
    expect(removeWidget({ widgets }, "b").widgets).toEqual([widgets[0], widgets[2]] as never);
  });

  test("the last widget cannot be removed", () => {
    const single = { widgets: [widgets[0]] } as DashboardLayout;
    expect(removeWidget(single, "a")).toBe(single);
  });

  test("restoring puts the widget back at its place and keeps later edits", () => {
    const removed = removeWidget({ widgets }, "b");
    const edited = { widgets: removed.widgets.map((w) => (w.id === "c" ? { ...w, span: 12 } : w)) };
    expect(restoreWidget(edited, widgets[1] as never, 1).widgets).toEqual([
      widgets[0],
      widgets[1],
      { ...widgets[2], span: 12 },
    ] as never);
  });

  test("restoring a widget that is already back changes nothing", () => {
    const layout = { widgets };
    expect(restoreWidget(layout, widgets[1] as never, 1)).toBe(layout);
  });
});

describe("renaming a widget while editing", () => {
  const widgets: DashboardLayout["widgets"] = [
    { id: "a", kind: "metric", metric: "freeCash" },
    { id: "b", kind: "section", section: "balances", title: "Mis saldos" },
    {
      id: "c",
      kind: "custom",
      title: "Resumen",
      spec: {
        root: "v",
        elements: { v: { type: "MetricValue", props: { metric: "cash" }, children: [] } },
      },
    },
  ];

  test("a metric or section card takes a trimmed title and keeps everything else", () => {
    const renamed = renameWidget({ widgets }, "a", "  Lo que me queda ", "es");
    expect(renamed.widgets[0]).toEqual({
      id: "a",
      kind: "metric",
      metric: "freeCash",
      title: { es: "Lo que me queda" },
    });
    expect(DashboardLayoutSchema.safeParse(renamed).success).toBe(true);
  });

  test("an empty title brings back the default name, except on custom cards", () => {
    expect(renameWidget({ widgets }, "b", "  ", "es").widgets[1]).toEqual({
      id: "b",
      kind: "section",
      section: "balances",
    });
    const layout = { widgets };
    expect(renameWidget(layout, "c", "", "es")).toBe(layout);
  });
});

test("a custom card with a table takes the size of a table, other custom cards stay small", () => {
  const value = { type: "MetricValue", props: { metric: "cash" }, children: [] };
  const table = {
    type: "Table",
    props: { dataset: "accounts", columns: [{ field: "name", label: "Cuenta", format: "text" }] },
    children: [],
  };
  const card = (element: unknown) =>
    ({
      id: "c",
      kind: "custom",
      title: "C",
      spec: { root: "x", elements: { x: element } },
    }) as never;
  expect(idealSize(card(table))).toEqual({ span: 6, rows: 2 });
  expect(idealSize(card(value))).toEqual({ span: 4, rows: 1 });
});
