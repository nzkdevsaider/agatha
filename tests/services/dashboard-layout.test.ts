import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { CivilDate } from "../../src/core/calendar";
import { DEFAULT_DASHBOARD_LAYOUT } from "../../src/core/dashboard";
import { createModuleTools } from "../../src/modules/registry";
import { createAgathaApp } from "../../src/server/routes";
import { AiChatService } from "../../src/services/ai-chat-service";
import { DashboardService } from "../../src/services/dashboard-service";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

const chartLayout = {
  widgets: [
    {
      id: "cards",
      kind: "chart",
      title: "Deuda por tarjeta",
      dataset: "cards",
      spec: { mark: "bar", encoding: { x: { field: "name" }, y: { field: "debt" } } },
    },
  ],
};

describe("dashboard layout", () => {
  let env: TestEnv;
  let service: DashboardService;

  beforeEach(() => {
    env = createTestEnv();
    service = new DashboardService(env.queryService, env.settingsService);
  });

  afterEach(() => {
    env.cleanup();
  });

  test("starts with the default layout and nothing to undo", () => {
    expect(service.getLayout()).toEqual({ layout: DEFAULT_DASHBOARD_LAYOUT, canUndo: false });
  });

  test("a saved layout can be undone back to the previous one, and reset to the default", () => {
    service.setLayout(chartLayout);
    expect(service.getLayout().layout.widgets[0]?.id).toBe("cards");
    expect(service.getLayout().canUndo).toBe(true);

    service.undo();
    expect(service.getLayout()).toEqual({ layout: DEFAULT_DASHBOARD_LAYOUT, canUndo: false });

    service.setLayout(chartLayout);
    service.reset();
    expect(service.getLayout().layout).toEqual(DEFAULT_DASHBOARD_LAYOUT);
    service.undo();
    expect(service.getLayout().layout.widgets[0]?.id).toBe("cards");
  });

  test("the history lists earlier versions newest first with who saved them, and any can be restored", () => {
    service.setLayout(chartLayout, "ai");
    service.setLayout({ widgets: [{ id: "net", kind: "metric", metric: "netPosition" }] }, "user");

    const history = service.getHistory();
    expect(history.current.source).toBe("user");
    expect(history.current.layout.widgets[0]?.id).toBe("net");
    expect(history.items.map((version) => [version.source, version.layout.widgets[0]?.id])).toEqual(
      [
        ["ai", "cards"],
        ["default", "free-cash"],
      ],
    );
    expect(history.items[0]?.savedAt).toEqual(expect.any(String));
    expect(history.items[1]?.savedAt).toBeNull();

    service.restore(1);
    const after = service.getHistory();
    expect(after.current.layout).toEqual(DEFAULT_DASHBOARD_LAYOUT);
    expect(after.current.source).toBe("user");
    expect(after.items.map((version) => version.layout.widgets[0]?.id)).toEqual([
      "net",
      "cards",
      "free-cash",
    ]);
    expect(() => service.restore(9)).toThrow();
  });

  test("an invalid layout is rejected and the saved one is kept", () => {
    expect(() =>
      service.setLayout({
        widgets: [
          { id: "x", kind: "chart", dataset: "cards", spec: { mark: "bar", data: { url: "x" } } },
        ],
      }),
    ).toThrow();
    expect(service.getLayout().layout).toEqual(DEFAULT_DASHBOARD_LAYOUT);
  });

  test("the net worth history runs from the first cycle with movements up to the current one", () => {
    env.ledgerService.commitTransaction({
      accountId: "acc-checking",
      type: "Income",
      amountCents: 50000,
      category: "Payroll",
      description: "Old payroll",
      occurredOn: "2026-10-03",
    });

    const history = service.facts("2026-12-16" as CivilDate).netWorthHistory;

    expect(history.map((row) => row.payCycleId)).toEqual([
      "2026-09-Q30",
      "2026-10-Q15",
      "2026-10-Q30",
      "2026-11-Q15",
      "2026-11-Q30",
      "2026-12-Q15",
    ]);
    expect((history.at(-1)?.netWorthCents ?? 0) - (history[0]?.netWorthCents ?? 0)).toBe(0);
  });

  test("spending by category sums the cycle's real expenses per category, largest first", () => {
    const service = new DashboardService(env.queryService, env.settingsService);
    const commit = (
      type: "RealExpense" | "Income",
      category: string,
      amountCents: number,
      occurredOn: string,
    ) =>
      env.ledgerService.commitTransaction(
        {
          accountId: "acc-checking",
          type,
          amountCents,
          category,
          description: category,
          occurredOn,
        },
        "test",
      );
    commit("RealExpense", "Transport", 1000, "2027-03-16");
    commit("RealExpense", "Groceries", 1250, "2027-03-17");
    commit("RealExpense", "Groceries", 1750, "2027-03-20");
    commit("Income", "Salary", 90000, "2027-03-16");
    commit("RealExpense", "Groceries", 5000, "2027-03-10");

    expect(service.facts("2027-03-18").spendingByCategory).toEqual([
      { category: "Groceries", amountCents: 3000 },
      { category: "Transport", amountCents: 1000 },
    ]);
  });

  test("describe explains every widget with its proven formula or dataset definition", () => {
    const today = "2026-12-16";
    const described = service.describe(today);
    const freeCash = described.widgets.find((widget) => widget.id === "free-cash");
    expect(freeCash?.kind).toBe("metric");
    expect(freeCash?.explanation).toMatch(/^L = C − Q − U − P = /);
    expect(freeCash?.verified).toBe(true);
    const chart = described.widgets.find((widget) => widget.id === "forecast-chart");
    expect(chart?.explanation).toContain("projectedFree = income − committed");
  });

  test("describe names widgets as the user sees them and explains a custom card through its metrics", () => {
    service.setLayout({
      widgets: [
        {
          id: "free-cash",
          kind: "custom",
          title: "Efectivo libre",
          spec: {
            root: "stack",
            elements: {
              stack: { type: "Stack", props: { gap: "sm" }, children: ["value", "days"] },
              value: { type: "MetricValue", props: { metric: "freeCash" }, children: [] },
              days: {
                type: "MetricLine",
                props: { metric: "remainingDays", label: null },
                children: [],
              },
            },
          },
        },
        { id: "committed", kind: "metric", metric: "committed" },
      ],
    });
    const described = service.describe("2026-12-16");
    const custom = described.widgets.find((widget) => widget.id === "free-cash");
    expect(custom).toMatchObject({ kind: "custom", title: "Efectivo libre", verified: true });
    expect(custom?.explanation).toMatch(/^L = C − Q − U − P = /m);
    expect(custom?.explanation).toMatch(/^R = N = /m);
    expect(custom?.explanation).toContain('"MetricLine"');
    const committed = described.widgets.find((widget) => widget.id === "committed");
    expect(committed?.shownAs).toBe("Comprometido del ciclo / Committed this cycle");
  });

  test("the layout routes save, list history, restore and reset, and the dashboard payload carries the layout", async () => {
    const app = createAgathaApp({ ...env });
    const put = await app.request("/api/dashboard/layout", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(chartLayout),
    });
    expect(put.status).toBe(200);
    const dashboard = (await (await app.request("/api/dashboard?today=2026-12-16")).json()) as {
      layout: { widgets: Array<{ id: string }> };
      metrics: Record<string, { verified: boolean }>;
    };
    expect(dashboard.layout.widgets[0]?.id).toBe("cards");
    expect(dashboard.metrics.freeCash?.verified).toBe(true);

    const history = (await (await app.request("/api/dashboard/layout/history")).json()) as {
      current: { source: string };
      items: Array<{ source: string }>;
    };
    expect(history.current.source).toBe("user");
    expect(history.items.map((version) => version.source)).toEqual(["default"]);

    const restore = await app.request("/api/dashboard/layout/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ index: 0 }),
    });
    expect(((await restore.json()) as { layout: unknown }).layout).toEqual(
      DEFAULT_DASHBOARD_LAYOUT,
    );

    const reset = await app.request("/api/dashboard/layout/reset", { method: "POST" });
    expect(reset.status).toBe(200);
    const bad = await app.request("/api/dashboard/layout", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ widgets: [] }),
    });
    expect(bad.status).toBe(400);
  });
});

describe("set_dashboard_layout tool", () => {
  let env: TestEnv;
  let service: DashboardService;
  const setLayout = (args: unknown) =>
    createModuleTools(env as never)
      .find((tool) => tool.name === "set_dashboard_layout")
      ?.execute(args);
  const netWorthChart = {
    id: "net-worth",
    kind: "chart",
    title: "Patrimonio neto",
    dataset: "netWorth",
    headline: ["netPosition", "netWorthChange"],
    spec: { mark: "line", encoding: { x: { field: "cycle" }, y: { field: "netWorth" } } },
  };

  beforeEach(() => {
    env = createTestEnv();
    service = new DashboardService(env.queryService, env.settingsService);
  });

  afterEach(() => {
    env.cleanup();
  });

  test("a card element without children is saved with no children", () => {
    setLayout({
      widgets: [
        {
          id: "owed",
          kind: "custom",
          title: "Owed",
          spec: {
            root: "body",
            elements: {
              body: { type: "Stack", props: { gap: "sm" }, children: ["note"] },
              note: { type: "Text", props: { content: "Hi", tone: null } },
            },
          },
        },
      ],
    });

    const saved = service
      .getLayout()
      .layout.widgets.find((widget) => widget.id === "owed") as unknown as {
      spec: { elements: Record<string, { children: string[] }> };
    };
    expect(saved.spec.elements.note?.children).toEqual([]);
  });

  test("saving a card reports which of its elements always show", () => {
    const result = setLayout({
      widgets: [
        {
          id: "owed",
          kind: "custom",
          title: "Owed",
          spec: {
            root: "body",
            elements: {
              body: { type: "Stack", props: { gap: "sm" }, children: ["list", "done"] },
              list: {
                type: "Table",
                props: {
                  dataset: "unpaidObligations",
                  columns: [{ field: "name", label: "Name", format: "text" }],
                  filter: null,
                  sort: null,
                  limit: null,
                },
                children: [],
                visible: [{ $state: "/rows/unpaidObligations", gt: 0 }],
              },
              done: { type: "Text", props: { content: "All paid", tone: null }, children: [] },
            },
          },
        },
      ],
    }) as {
      alwaysShown: Array<{ widget: string; element: string; type: string; content?: string }>;
    };

    expect(result.alwaysShown).toEqual([
      { widget: "owed", element: "done", type: "Text", content: "All paid" },
    ]);
  });

  test("adding a widget keeps every existing widget untouched", () => {
    setLayout({ widgets: [netWorthChart] });

    expect(service.getLayout().layout.widgets).toEqual([
      ...DEFAULT_DASHBOARD_LAYOUT.widgets,
      netWorthChart,
    ] as never);
  });

  test("a widget sent again under a new id updates the existing metric or section instead of duplicating it", () => {
    setLayout({
      widgets: [{ id: "balances-section", kind: "section", section: "balances", span: 6 }],
    });

    const widgets = service.getLayout().layout.widgets;
    expect(widgets.filter((w) => w.kind === "section" && w.section === "balances")).toEqual([
      {
        id: "balances",
        kind: "section",
        section: "balances",
        span: 6,
        title: { es: "Saldos", en: "Balances" },
      },
    ]);
    expect(widgets).toHaveLength(DEFAULT_DASHBOARD_LAYOUT.widgets.length);
  });

  test("a renamed metric card is described by its own title", () => {
    service.setLayout({
      widgets: [{ id: "committed", kind: "metric", metric: "committed", title: "Lo comprometido" }],
    });

    const described = service.describe("2026-12-16").widgets.find((w) => w.id === "committed");
    expect(described?.shownAs).toBe("Lo comprometido");
  });

  test("restyling a metric card as a custom card with its id keeps its place and size", () => {
    service.setLayout({
      widgets: [
        { id: "free-cash", kind: "metric", metric: "freeCash", span: 5, rows: 1, x: 2, y: 0 },
        { id: "committed", kind: "metric", metric: "committed" },
      ],
    });
    const custom = {
      id: "free-cash",
      kind: "custom",
      title: "Efectivo libre",
      spec: {
        root: "stack",
        elements: {
          stack: { type: "Stack", props: { gap: "sm" }, children: ["value"] },
          value: { type: "MetricValue", props: { metric: "freeCash" }, children: [] },
        },
      },
    };

    setLayout({ widgets: [custom] });

    expect(service.getLayout().layout.widgets).toEqual([
      { ...custom, span: 5, rows: 1, x: 2, y: 0 },
      { id: "committed", kind: "metric", metric: "committed" },
    ] as never);

    setLayout({
      widgets: [{ id: "free-cash", kind: "metric", metric: "freeCash", span: 9, x: 0 }],
    });

    expect(service.getLayout().layout.widgets[0]).toEqual({
      id: "free-cash",
      kind: "metric",
      title: "Efectivo libre",
      metric: "freeCash",
      span: 9,
      rows: 1,
      x: 0,
      y: 0,
    });
  });

  test("the AI never changes the title of a card that already exists", () => {
    service.setLayout({
      widgets: [
        { id: "titled", kind: "metric", metric: "cash", title: "Mi efectivo" },
        { id: "plain", kind: "metric", metric: "committed" },
      ],
    });

    setLayout({
      widgets: [
        { id: "titled", kind: "metric", metric: "cardDebt", title: "Otro nombre" },
        { id: "plain", kind: "metric", metric: "committed", title: "Nuevo nombre" },
        { id: "fresh", kind: "metric", metric: "leaks", title: "Fugas del mes" },
      ],
    });

    expect(service.getLayout().layout.widgets).toEqual([
      { id: "titled", kind: "metric", metric: "cardDebt", title: "Mi efectivo" },
      { id: "plain", kind: "metric", metric: "committed" },
      { id: "fresh", kind: "metric", metric: "leaks", title: "Fugas del mes" },
    ] as never);
  });

  test("an untitled card redesigned as a custom card keeps the name it showed, in the chat language", () => {
    const spec = {
      root: "value",
      elements: { value: { type: "MetricValue", props: { metric: "committed" }, children: [] } },
    };
    service.setLayout({
      widgets: [
        { id: "plain", kind: "metric", metric: "committed" },
        { id: "titled", kind: "custom", title: "Mi resumen", spec },
      ],
    });

    setLayout({
      locale: "en",
      widgets: [
        { id: "plain", kind: "custom", title: "Invented", spec },
        { id: "titled", kind: "custom", title: "Renombrada", spec },
      ],
    });

    expect(service.getLayout().layout.widgets.map((w) => w.title)).toEqual([
      "Committed this cycle",
      "Mi resumen",
    ]);
  });

  test("the chat redesigns a default card and it keeps its titles in every language", async () => {
    let calls = 0;
    const mockFetch = (async () => {
      calls += 1;
      const message =
        calls === 1
          ? {
              content: null,
              tool_calls: [
                {
                  id: "call-1",
                  type: "function",
                  function: {
                    name: "set_dashboard_layout",
                    arguments: JSON.stringify({
                      locale: "es",
                      widgets: [
                        {
                          id: "committed",
                          kind: "custom",
                          title: "Invented",
                          spec: {
                            root: "value",
                            elements: {
                              value: {
                                type: "MetricValue",
                                props: { metric: "committed" },
                                children: [],
                              },
                            },
                          },
                        },
                      ],
                    }),
                  },
                },
              ],
            }
          : { content: "Done." };
      return new Response(
        JSON.stringify({ choices: [{ message: { role: "assistant", ...message } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch;
    const ai = new AiChatService(
      env as never,
      { baseUrl: "http://127.0.0.1:1/v1", model: "test" },
      mockFetch,
    );

    await ai.chat({ messages: [{ role: "user", content: "Redesign committed" }], locale: "en" });

    const committed = service.getLayout().layout.widgets.find((w) => w.id === "committed");
    expect(committed?.kind).toBe("custom");
    expect(committed?.title).toEqual({ es: "Comprometido del ciclo", en: "Committed this cycle" });
  });

  test("a table card is explained by its dataset and the tool steers lists to tables", () => {
    setLayout({
      widgets: [
        {
          id: "balances-table",
          kind: "custom",
          title: "Saldos de cuentas y tarjetas",
          spec: {
            root: "table",
            elements: {
              table: {
                type: "Table",
                props: {
                  dataset: "accounts",
                  columns: [
                    { field: "name", label: "Cuenta", format: "text" },
                    { field: "balance", label: "Saldo", format: "usd" },
                  ],
                },
                children: [],
              },
            },
          },
        },
      ],
    });

    const table = service.describe("2026-12-16").widgets.find((w) => w.id === "balances-table");
    expect(table?.verified).toBe(true);
    expect(table?.explanation).toContain('Table of dataset "accounts"');
    expect(table?.explanation).toContain("balance: Ledger balance (USD)");
    const tool = createModuleTools(env as never).find((t) => t.name === "set_dashboard_layout");
    expect(tool?.description).toContain("use a custom card with a Table, not a chart");
  });

  test("a chart with a mark Vega-Lite does not have is refused and points to a table card", () => {
    const before = service.getLayout().layout;
    const tableChart = {
      id: "accounts-table-card",
      kind: "chart",
      title: "Saldos",
      dataset: "accounts",
      spec: {
        mark: { type: "table" },
        encoding: { columns: [{ field: "name", label: "Cuenta", format: "text" }] },
      },
    };
    const layered = {
      ...tableChart,
      id: "layered",
      spec: { layer: [{ mark: "bar" }, { mark: { type: "grid" } }] },
    };

    expect(() => setLayout({ widgets: [tableChart] })).toThrow(
      /table\\?" is not a Vega-Lite mark.*custom card with a Table/,
    );
    expect(() => setLayout({ widgets: [layered] })).toThrow(/grid\\?" is not a Vega-Lite mark/);
    expect(service.getLayout().layout).toEqual(before);
    service.setLayout({ widgets: [tableChart] } as never);
    expect(service.getLayout().layout.widgets.map((w) => w.id)).toEqual(["accounts-table-card"]);
  });

  test("a chart can filter and sort its rows with Vega-Lite", () => {
    setLayout({
      widgets: [
        {
          id: "top-spending",
          kind: "chart",
          title: { es: "Mayores gastos", en: "Top spending" },
          dataset: "spendingByCategory",
          spec: {
            transform: [{ filter: "datum.amount > 10" }],
            mark: "bar",
            encoding: {
              x: { field: "category", type: "nominal", sort: "-y" },
              y: { field: "amount", type: "quantitative" },
            },
          },
        },
      ],
    });

    expect(service.getLayout().layout.widgets.at(-1)?.id).toBe("top-spending");
  });

  test("sending a card exactly as it is fails instead of reporting a change", () => {
    const before = service.getHistory().items.length;
    const balances = service.getLayout().layout.widgets.find((w) => w.id === "balances");

    expect(() => setLayout({ widgets: [balances] })).toThrow(/did not change/);
    expect(service.getHistory().items).toHaveLength(before);
  });

  test("changing a card of the same kind keeps the size and position it had", () => {
    service.setLayout({
      widgets: [
        { id: "free-cash", kind: "metric", metric: "freeCash", span: 5, rows: 1, x: 2, y: 0 },
      ],
    });

    setLayout({ widgets: [{ id: "free-cash", kind: "metric", metric: "committed" }] });

    expect(service.getLayout().layout.widgets[0]).toEqual({
      id: "free-cash",
      kind: "metric",
      metric: "committed",
      span: 5,
      rows: 1,
      x: 2,
      y: 0,
    });
  });

  test("a custom card with a spec outside the catalog is rejected and the layout stays", () => {
    const before = service.getLayout().layout;
    const invalid = {
      id: "free-cash",
      kind: "custom",
      title: "Efectivo libre",
      spec: {
        root: "value",
        elements: { value: { type: "Iframe", props: {}, children: [] } },
      },
    };

    expect(() => setLayout({ widgets: [invalid] })).toThrow();
    expect(service.getLayout().layout).toEqual(before);
  });

  test("describe_dashboard carries the custom card catalog", () => {
    const described = createModuleTools(env as never)
      .find((tool) => tool.name === "describe_dashboard")
      ?.execute({ today: "2026-12-16" }) as { catalog: { customCards: string } };
    expect(described.catalog.customCards).toContain("MetricLine");
  });

  test("only the ids listed in remove are deleted", () => {
    const [first, ...rest] = DEFAULT_DASHBOARD_LAYOUT.widgets;

    setLayout({ remove: [first?.id] });

    expect(service.getLayout().layout.widgets).toEqual(rest);
  });
});
