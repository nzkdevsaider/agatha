import { describe, expect, test } from "bun:test";
import {
  DEFAULT_DASHBOARD_LAYOUT,
  type DashboardFacts,
  DashboardLayoutSchema,
  DashboardWidgetSchema,
  applyRange,
  evaluateDataset,
  evaluateFormula,
  evaluateMetric,
  pendingObligationsCents,
  selectRows,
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
    {
      id: "acc-credit",
      name: "Visa",
      type: "CreditCard",
      balanceCents: -15000,
      creditLimitCents: 100000,
    },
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
  netWorthHistory: [
    { payCycleId: "2026-11-Q30", netWorthCents: 30000 },
    { payCycleId: "2026-12-Q15", netWorthCents: 40155 },
  ],
};

describe("dashboard formulas", () => {
  test("accounts show what is available: the card limit minus its debt, the balance otherwise", () => {
    const noLimit = {
      ...facts,
      accounts: [{ id: "acc-amex", name: "Amex", type: "CreditCard", balanceCents: -5000 }],
    };

    expect(evaluateDataset("accounts", facts).rows).toEqual([
      {
        name: "Cuenta principal",
        type: "Checking",
        balance: 481.55,
        limit: null,
        available: 481.55,
      },
      { name: "Emergencia", type: "Savings", balance: 70, limit: null, available: 70 },
      { name: "Visa", type: "CreditCard", balance: -150, limit: 1000, available: 850 },
    ]);
    expect(evaluateDataset("accounts", noLimit).rows).toEqual([
      { name: "Amex", type: "CreditCard", balance: -50, limit: null, available: null },
    ]);
  });

  test("the net worth dataset lists each cycle close with its change against the previous one", () => {
    expect(evaluateDataset("netWorth", facts).rows).toEqual([
      { cycle: "2026-11-Q30", netWorth: 300, change: null },
      { cycle: "2026-12-Q15", netWorth: 401.55, change: 101.55 },
    ]);
  });

  test("a range keeps only the last cycles of the history and the change follows the range", () => {
    const longHistory: DashboardFacts = {
      ...facts,
      netWorthHistory: [
        { payCycleId: "2026-09-Q30", netWorthCents: 10000 },
        { payCycleId: "2026-10-Q15", netWorthCents: 15000 },
        { payCycleId: "2026-10-Q30", netWorthCents: 20000 },
        { payCycleId: "2026-11-Q15", netWorthCents: 25000 },
        { payCycleId: "2026-11-Q30", netWorthCents: 30000 },
        { payCycleId: "2026-12-Q15", netWorthCents: 40155 },
      ],
    };

    const lastMonth = applyRange(longHistory, "1m");
    expect(lastMonth.netWorthHistory.map((row) => row.payCycleId)).toEqual([
      "2026-11-Q30",
      "2026-12-Q15",
    ]);
    expect(evaluateMetric("netWorthChange", lastMonth).value).toBe(10155);
    expect(evaluateMetric("netWorthChange", applyRange(longHistory, "all")).value).toBe(30155);
    expect(applyRange(longHistory, "all")).toBe(longHistory);
  });

  test("range filters are accepted only on time series datasets", () => {
    const chart = {
      id: "net-worth",
      kind: "chart",
      spec: { mark: "line" },
      filters: { range: { options: ["1m", "3m", "all"], default: "3m" } },
    };
    expect(DashboardWidgetSchema.safeParse({ ...chart, dataset: "netWorth" }).success).toBe(true);
    expect(DashboardWidgetSchema.safeParse({ ...chart, dataset: "accounts" }).success).toBe(false);
    expect(
      DashboardWidgetSchema.safeParse({
        ...chart,
        dataset: "netWorth",
        filters: { range: { options: ["1m"], default: "all" } },
      }).success,
    ).toBe(false);
  });

  test("the net worth change is proven as the last net worth of the period minus the first", () => {
    const metric = evaluateMetric("netWorthChange", facts);
    expect(metric.value).toBe(10155);
    expect(metric.verified).toBe(true);
    expect(metric.text).toBe("V = N − M = 401.55 − 300.00 = 101.55");
  });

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

  test("remaining days is a days metric proven by the pay cycle calendar", () => {
    const metric = evaluateMetric("remainingDays", facts);
    expect(metric).toMatchObject({ value: 14, unit: "days", verified: true });
    expect(metric.text).toBe("R = N = 14 = 14");
  });

  test("committed sums the actual amount of paid obligations and the expected of the rest", () => {
    const metric = evaluateMetric("committed", facts);
    expect(metric.terms[0]?.items).toEqual([
      { label: "Luz", value: 12000 },
      { label: "Internet", value: 8000 },
    ]);
    expect(metric.verified).toBe(true);
  });

  test("the unpaid obligations dataset lists only this cycle's unpaid obligations with the days left before they turn overdue", () => {
    const dataset = evaluateDataset("unpaidObligations", {
      ...facts,
      today: "2026-12-18",
      obligations: [
        { ...facts.obligations[0], maxGraceDays: 3 },
        { ...facts.obligations[1], maxGraceDays: 0 },
        {
          name: "Agua",
          category: "Utilities",
          status: "Overdue",
          expectedCents: 2500,
          actualCents: null,
          dueDate: "2026-12-16",
          maxGraceDays: 1,
        },
      ],
    } as never);

    expect(dataset.rows).toEqual([
      { name: "Luz", dueDate: "2026-12-20", amount: 120, status: "Upcoming", daysUntilOverdue: 6 },
      { name: "Agua", dueDate: "2026-12-16", amount: 25, status: "Overdue", daysUntilOverdue: 0 },
    ]);
  });

  test("the previous unpaid obligations dataset tells the cycle each pending obligation belongs to", () => {
    const dataset = evaluateDataset("previousUnpaidObligations", {
      ...facts,
      today: "2026-12-18",
      pendingPreviousObligations: [
        {
          name: "Seguro",
          category: "Insurance",
          status: "Overdue",
          expectedCents: 4000,
          actualCents: null,
          dueDate: "2026-12-05",
          maxGraceDays: 0,
          payCycleId: "2026-11-Q30",
        },
      ],
    } as never);

    expect(dataset.rows).toEqual([
      {
        name: "Seguro",
        cycle: "2026-11-Q30",
        dueDate: "2026-12-05",
        amount: 40,
        status: "Overdue",
        daysUntilOverdue: 0,
      },
    ]);
  });

  test("the spending by category dataset lists each category with its amount in dollars", () => {
    const dataset = evaluateDataset("spendingByCategory", {
      ...facts,
      spendingByCategory: [
        { category: "Groceries", amountCents: 3000 },
        { category: "Transport", amountCents: 1000 },
      ],
    });
    expect(dataset.rows).toEqual([
      { category: "Groceries", amount: 30 },
      { category: "Transport", amount: 10 },
    ]);
  });

  test("datasets expose rows in dollars and prove derived fields", () => {
    const forecast = evaluateDataset("forecast", facts);
    expect(forecast.rows).toEqual([
      { cycle: "2026-12-Q30", income: 1000, committed: 400, projectedFree: 600 },
    ]);
    expect(forecast.verified).toBe(true);
  });
});

describe("free cash card", () => {
  test("its footnote is what is still owed on obligations, this cycle and earlier ones, or nothing", () => {
    expect(pendingObligationsCents(facts.summary)).toBe(17000);
    expect(
      pendingObligationsCents({
        ...facts.summary,
        unpaidCommittedCents: 0,
        priorCycleUnpaidCents: 0,
      }),
    ).toBeNull();
  });
});

describe("table row selection", () => {
  const rows = [
    { name: "Luz", amount: 12, dueDate: "2026-12-20", status: "Upcoming" },
    { name: "Agua", amount: 25, dueDate: "2026-12-16", status: "Overdue" },
    { name: "Internet", amount: 8, dueDate: "2026-12-18", status: "PaidWithProof" },
    { name: "Gas", amount: 30, dueDate: "2026-12-22", status: "Upcoming" },
  ];

  test("keeps the rows matching every filter, sorted and limited", () => {
    expect(
      selectRows(rows, {
        filter: [
          { field: "status", op: "neq", value: "PaidWithProof" },
          { field: "amount", op: "gte", value: 12 },
        ],
        sort: { field: "amount", direction: "desc" },
        limit: 2,
      }).map((row) => row.name),
    ).toEqual(["Gas", "Agua"]);
  });

  test("a null cell matches only eq null and never an ordering comparison", () => {
    const withNull = [
      { name: "a", value: 5 },
      { name: "b", value: null },
    ];
    const names = (op: "eq" | "neq" | "gt" | "gte" | "lt" | "lte", value: number | null) =>
      selectRows(withNull, { filter: [{ field: "value", op, value }] }).map((row) => row.name);
    expect(names("eq", null)).toEqual(["b"]);
    expect(names("neq", null)).toEqual(["a"]);
    for (const op of ["gt", "gte", "lt", "lte"] as const) expect(names(op, 0)).not.toContain("b");
  });

  test("compares dates as text and keeps the dataset order without sort", () => {
    expect(
      selectRows(rows, { filter: [{ field: "dueDate", op: "lt", value: "2026-12-20" }] }).map(
        (row) => row.name,
      ),
    ).toEqual(["Agua", "Internet"]);
    expect(selectRows(rows, {})).toEqual(rows);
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
