import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { DEFAULT_DASHBOARD_LAYOUT } from "../../src/core/dashboard";
import { createAgathaApp } from "../../src/server/routes";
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
