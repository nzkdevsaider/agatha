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

  test("the layout routes save, undo and reset, and the dashboard payload carries the layout", async () => {
    const app = createAgathaApp({ ...env });
    const put = await app.request("/api/dashboard/layout", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(chartLayout),
    });
    expect(put.status).toBe(200);
    const dashboard = (await (await app.request("/api/dashboard?today=2026-12-16")).json()) as {
      layout: { widgets: Array<{ id: string }> };
      canUndoLayout: boolean;
      metrics: Record<string, { verified: boolean }>;
    };
    expect(dashboard.layout.widgets[0]?.id).toBe("cards");
    expect(dashboard.canUndoLayout).toBe(true);
    expect(dashboard.metrics.freeCash?.verified).toBe(true);

    const undo = await app.request("/api/dashboard/layout/undo", { method: "POST" });
    expect(((await undo.json()) as { layout: unknown }).layout).toEqual(DEFAULT_DASHBOARD_LAYOUT);
    const bad = await app.request("/api/dashboard/layout", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ widgets: [] }),
    });
    expect(bad.status).toBe(400);
  });
});
