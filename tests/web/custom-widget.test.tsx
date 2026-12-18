import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import {
  type DashboardFacts,
  DashboardWidgetSchema,
  type DatasetId,
  type MetricId,
  evaluateDataset,
  evaluateMetric,
} from "../../src/core/dashboard";
import { CustomWidgetContent } from "../../src/web/components/organisms/dashboard/CustomWidgetContent";
import { I18nProvider } from "../../src/web/i18n";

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
  accounts: [
    { id: "acc-checking", name: "Principal", type: "Checking", balanceCents: 38100 },
    { id: "acc-card", name: "Visa", type: "CreditCard", balanceCents: -91232 },
  ],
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

const render = (cardSpec: unknown = spec) =>
  renderToString(
    <I18nProvider>
      <CustomWidgetContent
        spec={cardSpec}
        rowsOf={(id: DatasetId) => evaluateDataset(id, facts).rows}
        formatUsd={(dollars: number) => `$${dollars.toFixed(2)}`}
        metricOf={(id: MetricId) => evaluateMetric(id, facts)}
        labelOf={(id: MetricId) => (id === "remainingDays" ? "Días restantes" : id)}
        format={(metric) =>
          metric.unit === "usd" ? `$${(metric.value / 100).toFixed(2)}` : `${metric.value} días`
        }
      />
    </I18nProvider>,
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

  test("a table shows every row of its dataset with labeled, formatted columns", () => {
    const html = render({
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
    });
    for (const text of ["Cuenta", "Saldo", "Principal", "$381.00", "Visa", "$-912.32"]) {
      expect(html).toContain(text);
    }
  });

  const conditionForms = {
    comparisons: {
      current: [{ $state: "/rows/unpaidObligations", gt: 0 }],
      previous: [{ $state: "/rows/previousUnpaidObligations", gt: 0 }],
      none: [
        { $state: "/rows/unpaidObligations", eq: 0 },
        { $state: "/rows/previousUnpaidObligations", eq: 0 },
      ],
    },
    "truthy and not": {
      current: { $state: "/rows/unpaidObligations" },
      previous: { $state: "/rows/previousUnpaidObligations" },
      none: [
        { $state: "/rows/unpaidObligations", not: true },
        { $state: "/rows/previousUnpaidObligations", not: true },
      ],
    },
  };

  test.each(Object.entries(conditionForms))(
    "a text shown only when both tables are empty replaces them, and the tables show while they have rows (%s)",
    (_form, visible) => {
      const leaksCard = {
        root: "stack",
        elements: {
          stack: { type: "Stack", props: { gap: "md" }, children: ["current", "previous", "none"] },
          current: {
            type: "Table",
            props: {
              dataset: "unpaidObligations",
              columns: [{ field: "name", label: "Pendientes del ciclo", format: "text" }],
            },
            children: [],
            visible: visible.current,
          },
          previous: {
            type: "Table",
            props: {
              dataset: "previousUnpaidObligations",
              columns: [{ field: "name", label: "Ciclos anteriores", format: "text" }],
            },
            children: [],
            visible: visible.previous,
          },
          none: {
            type: "Text",
            props: { content: "Sin fugas por el momento", tone: "muted" },
            children: [],
            visible: visible.none,
          },
        },
      };
      expect(
        DashboardWidgetSchema.safeParse({
          id: "leaks",
          kind: "custom",
          title: "Fugas",
          spec: leaksCard,
        }).success,
      ).toBe(true);
      const renderWith = (cardFacts: DashboardFacts) =>
        renderToString(
          <I18nProvider>
            <CustomWidgetContent
              spec={leaksCard}
              rowsOf={(id: DatasetId) => evaluateDataset(id, cardFacts).rows}
              formatUsd={(dollars: number) => `$${dollars}`}
              metricOf={(id: MetricId) => evaluateMetric(id, cardFacts)}
              labelOf={(id: MetricId) => id}
              format={(metric) => String(metric.value)}
            />
          </I18nProvider>,
        );
      const pending = {
        name: "Luz",
        category: "Utilities",
        status: "Due",
        expectedCents: 750,
        actualCents: null,
        dueDate: "2026-12-18",
      };

      const withPending = renderWith({ ...facts, obligations: [pending] });
      expect(withPending).toContain("Pendientes del ciclo");
      expect(withPending).not.toContain("Ciclos anteriores");
      expect(withPending).not.toContain("Sin fugas por el momento");

      const allPaid = renderWith({ ...facts, obligations: [], pendingPreviousObligations: [] });
      expect(allPaid).toContain("Sin fugas por el momento");
      expect(allPaid).not.toContain("Pendientes del ciclo");
      expect(allPaid).not.toContain("Ciclos anteriores");
    },
  );

  test("a table shows only its filtered rows in order, and a metric condition hides an element", () => {
    const cardFacts = {
      ...facts,
      obligations: [
        {
          name: "Luz",
          category: "U",
          status: "Upcoming",
          expectedCents: 1200,
          actualCents: null,
          dueDate: "2026-12-20",
        },
        {
          name: "Agua",
          category: "U",
          status: "Overdue",
          expectedCents: 2500,
          actualCents: null,
          dueDate: "2026-12-16",
        },
        {
          name: "Internet",
          category: "U",
          status: "PaidWithProof",
          expectedCents: 800,
          actualCents: 800,
          dueDate: "2026-12-18",
        },
      ],
    } as DashboardFacts;
    const html = renderToString(
      <I18nProvider>
        <CustomWidgetContent
          spec={{
            root: "stack",
            elements: {
              stack: { type: "Stack", props: { gap: "sm" }, children: ["table", "alert"] },
              table: {
                type: "Table",
                props: {
                  dataset: "obligations",
                  columns: [{ field: "name", label: "Nombre", format: "text" }],
                  filter: [{ field: "status", op: "neq", value: "PaidWithProof" }],
                  sort: { field: "amount", direction: "desc" },
                  limit: null,
                },
                children: [],
              },
              alert: {
                type: "Text",
                props: { content: "Efectivo en rojo", tone: null },
                children: [],
                visible: [{ $state: "/metrics/freeCash", lt: 0 }],
              },
            },
          }}
          rowsOf={(id: DatasetId) => evaluateDataset(id, cardFacts).rows}
          formatUsd={(dollars: number) => `$${dollars}`}
          metricOf={(id: MetricId) => evaluateMetric(id, cardFacts)}
          labelOf={(id: MetricId) => id}
          format={(metric) => String(metric.value)}
        />
      </I18nProvider>,
    );
    expect(html).not.toContain("Internet");
    expect(html.indexOf("Agua")).toBeGreaterThan(-1);
    expect(html.indexOf("Agua")).toBeLessThan(html.indexOf("Luz"));
    expect(html).not.toContain("Efectivo en rojo");
  });

  test("an element shows while its metric condition holds", () => {
    const html = render({
      root: "alert",
      elements: {
        alert: {
          type: "Text",
          props: { content: "Efectivo positivo", tone: null },
          children: [],
          visible: [{ $state: "/metrics/freeCash", gt: 0 }],
        },
      },
    });
    expect(html).toContain("Efectivo positivo");
  });

  test("a cycle column shows the month and the half of the pay cycle instead of its id", () => {
    const cycleFacts = {
      ...facts,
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
    } as DashboardFacts;
    const html = renderToString(
      <I18nProvider>
        <CustomWidgetContent
          spec={{
            root: "table",
            elements: {
              table: {
                type: "Table",
                props: {
                  dataset: "previousUnpaidObligations",
                  columns: [{ field: "cycle", label: "Ciclo", format: "cycle" }],
                },
                children: [],
              },
            },
          }}
          rowsOf={(id: DatasetId) => evaluateDataset(id, cycleFacts).rows}
          formatUsd={(dollars: number) => `$${dollars}`}
          metricOf={(id: MetricId) => evaluateMetric(id, cycleFacts)}
          labelOf={(id: MetricId) => id}
          format={(metric) => String(metric.value)}
        />
      </I18nProvider>,
    );
    expect(html).toContain("2026 · Q30");
    expect(html).not.toContain("2026-11-Q30");
  });
});
