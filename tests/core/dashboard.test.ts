import { describe, expect, test } from "bun:test";
import {
  DEFAULT_DASHBOARD_LAYOUT,
  type DashboardFacts,
  DashboardLayoutSchema,
  evaluateDataset,
  evaluateFormula,
  evaluateMetric,
} from "../../src/core/dashboard";

const facts: DashboardFacts = {
  summary: {
    freeCashCents: 31155,
    quarantinedCents: 0,
    unpaidCommittedCents: 12000,
    priorCycleUnpaidCents: 5000,
    totalCommittedCents: 20000,
    remainingDays: 14,
    dailyAllowanceCents: 2225,
  },
  accounts: [
    { id: "acc-checking", name: "Cuenta principal", type: "Checking", balanceCents: 48155 },
    { id: "acc-savings", name: "Emergencia", type: "Savings", balanceCents: 7000 },
    { id: "acc-credit", name: "Visa", type: "CreditCard", balanceCents: -15000 },
  ],
  obligations: [
    {
      name: "Luz",
      category: "Utilities",
      status: "Upcoming",
      expectedCents: 12000,
      actualCents: null,
      dueDate: "2026-12-20",
    },
    {
      name: "Internet",
      category: "Utilities",
      status: "PaidWithProof",
      expectedCents: 7500,
      actualCents: 8000,
      dueDate: "2026-12-16",
    },
  ],
  creditCards: [{ name: "Visa", debtCents: 15000 }],
  leaks: [{ code: "BILL_CREEP", amountCents: 500 }],
  forecast: [
    {
      payCycleId: "2026-12-Q30",
      expectedIncomeCents: 100000,
      expectedCommittedCents: 40000,
      projectedFreeCashCents: 60000,
    },
  ],
};

describe("dashboard formulas", () => {
  test("free cash is proven as checking minus reserve, unpaid and prior unpaid", () => {
    const metric = evaluateMetric("freeCash", facts);
    expect(metric.value).toBe(31155);
    expect(metric.verified).toBe(true);
    expect(metric.terms.map((term) => [term.symbol, term.value])).toEqual([
      ["C", 48155],
      ["Q", 0],
      ["U", 12000],
      ["P", 5000],
    ]);
    expect(metric.text).toBe("L = C − Q − U − P = 481.55 − 0.00 − 120.00 − 50.00 = 311.55");
  });

  test("a metric whose recomputed value differs from the reported one is not verified", () => {
    const metric = evaluateMetric("freeCash", {
      ...facts,
      summary: { ...facts.summary, freeCashCents: 1 },
    });
    expect(metric.verified).toBe(false);
    expect(metric.value).toBe(1);
  });

  test("daily allowance divides free cash by remaining days and rounds to cents", () => {
    const metric = evaluateMetric("dailyAllowance", facts);
    expect(metric.verified).toBe(true);
    expect(evaluateFormula(metric.expr, metric.terms)).toBe(2225);
  });

  test("committed sums the actual amount of paid obligations and the expected of the rest", () => {
    const metric = evaluateMetric("committed", facts);
    expect(metric.terms[0]?.items).toEqual([
      { label: "Luz", value: 12000 },
      { label: "Internet", value: 8000 },
    ]);
    expect(metric.verified).toBe(true);
  });

  test("datasets expose rows in dollars and prove derived fields", () => {
    const forecast = evaluateDataset("forecast", facts);
    expect(forecast.rows).toEqual([
      { cycle: "2026-12-Q30", income: 1000, committed: 400, projectedFree: 600 },
    ]);
    expect(forecast.verified).toBe(true);
  });
});

describe("dashboard layout schema", () => {
  test("the default layout is valid", () => {
    expect(DashboardLayoutSchema.safeParse(DEFAULT_DASHBOARD_LAYOUT).success).toBe(true);
  });

  test("chart specs cannot bring their own data, urls or links", () => {
    for (const spec of [
      { mark: "bar", data: { values: [{ a: 1 }] } },
      { mark: "bar", data: { url: "https://example.com/x.json" } },
      { mark: "bar", encoding: { href: { field: "a" } } },
      { layer: [{ mark: "bar", data: { url: "x" } }] },
    ]) {
      const result = DashboardLayoutSchema.safeParse({
        widgets: [{ id: "c1", kind: "chart", title: "X", dataset: "forecast", spec }],
      });
      expect(result.success).toBe(false);
    }
  });

  test("widget ids must be unique", () => {
    const result = DashboardLayoutSchema.safeParse({
      widgets: [
        { id: "a", kind: "metric", metric: "freeCash" },
        { id: "a", kind: "metric", metric: "committed" },
      ],
    });
    expect(result.success).toBe(false);
  });
});
