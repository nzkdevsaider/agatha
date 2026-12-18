import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { type DashboardFacts, type MetricId, evaluateMetric } from "../../src/core/dashboard";
import { CustomWidgetContent } from "../../src/web/pages/dashboard/CustomWidgetContent";

const facts: DashboardFacts = {
  summary: {
    freeCashCents: 26100,
    quarantinedCents: 0,
    unpaidCommittedCents: 12000,
    priorCycleUnpaidCents: 0,
    totalCommittedCents: 20000,
    remainingDays: 13,
    dailyAllowanceCents: 2008,
  },
  accounts: [{ id: "acc-checking", name: "Principal", type: "Checking", balanceCents: 38100 }],
  obligations: [],
  creditCards: [],
  leaks: [],
  forecast: [],
  netWorthHistory: [],
};

const spec = {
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

const render = () =>
  renderToString(
    <CustomWidgetContent
      spec={spec}
      metricOf={(id: MetricId) => evaluateMetric(id, facts)}
      labelOf={(id: MetricId) => (id === "remainingDays" ? "Días restantes" : id)}
      format={(metric) =>
        metric.unit === "usd" ? `$${(metric.value / 100).toFixed(2)}` : `${metric.value} días`
      }
    />,
  );

describe("custom widget content", () => {
  test("shows each metric with the formatter and its label, defaulting to the metric name", () => {
    const html = render();
    expect(html).toContain("$261.00");
    expect(html).toContain("En obligaciones");
    expect(html).toContain("$120.00");
    expect(html).toContain("Días restantes");
    expect(html).toContain("13 días");
  });
});
