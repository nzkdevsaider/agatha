import type { Meta, StoryObj } from "@storybook/react-vite";
import type { DatasetRow, MetricEvaluation, MetricId } from "../../../../core/dashboard";
import { CustomWidgetContent } from "./CustomWidgetContent";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const METRIC_VALUES: Partial<Record<MetricId, number>> = {
  freeCash: 1_204.5,
  dailyAllowance: 80.3,
  committed: 1_320.75,
  cardDebt: -856.62,
};

const METRIC_LABELS: Partial<Record<MetricId, string>> = {
  freeCash: "Free cash",
  dailyAllowance: "Daily allowance",
  committed: "Committed",
  cardDebt: "Card debt",
};

const ROWS: Partial<Record<string, DatasetRow[]>> = {
  accounts: [
    { name: "Example Bank Checking", type: "Checking", balance: 2_450.9 },
    { name: "Emergency Savings", type: "Savings", balance: 12_500 },
    { name: "Visa Platinum", type: "CreditCard", balance: -856.62 },
  ],
};

function metricEvaluation(id: MetricId): MetricEvaluation {
  return {
    id,
    symbol: id,
    unit: "money",
    description: METRIC_LABELS[id] ?? id,
    value: METRIC_VALUES[id] ?? 0,
    verified: true,
    expr: { kind: "term", id },
    terms: [],
    text: "",
  };
}

const meta = {
  title: "Organisms/Dashboard/CustomWidgetContent",
  component: CustomWidgetContent,
  parameters: { layout: "centered" },
  decorators: [
    (Story) => (
      <div className="@container w-80 rounded-xl border bg-card p-4">
        <Story />
      </div>
    ),
  ],
  args: {
    metricOf: metricEvaluation,
    labelOf: (id) => METRIC_LABELS[id] ?? id,
    format: (metric) => usd.format(metric.value),
    rowsOf: (dataset) => ROWS[dataset] ?? [],
    formatAmount: (dollars) => usd.format(dollars),
    spec: {
      root: "stack",
      elements: {
        stack: {
          type: "Stack",
          props: { gap: "md" },
          children: ["value", "line", "note", "badge"],
        },
        value: { type: "MetricValue", props: { metric: "freeCash" } },
        line: { type: "MetricLine", props: { metric: "committed", label: null } },
        note: { type: "Text", props: { content: "Updated after every payment", tone: "muted" } },
        badge: { type: "Badge", props: { text: "On track", tone: "default" } },
      },
    },
  },
} satisfies Meta<typeof CustomWidgetContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NegativeMetricAndDangerBadge: Story = {
  args: {
    spec: {
      root: "stack",
      elements: {
        stack: { type: "Stack", props: { gap: "sm" }, children: ["value", "badge"] },
        value: { type: "MetricValue", props: { metric: "cardDebt" } },
        badge: { type: "Badge", props: { text: "Over limit", tone: "danger" } },
      },
    },
  },
};

export const WithTable: Story = {
  decorators: [
    (Story) => (
      <div className="w-[34rem]">
        <Story />
      </div>
    ),
  ],
  args: {
    spec: {
      root: "stack",
      elements: {
        stack: { type: "Stack", props: { gap: "md" }, children: ["warning", "table"] },
        warning: { type: "Badge", props: { text: "Review balances", tone: "warning" } },
        table: {
          type: "Table",
          props: {
            dataset: "accounts",
            columns: [
              { field: "name", label: "Account", format: "text" },
              { field: "type", label: "Type", format: "text" },
              { field: "balance", label: "Balance", format: "money" },
            ],
          },
        },
      },
    },
  },
};

export const TableWithoutRows: Story = {
  args: {
    rowsOf: () => [],
    spec: {
      root: "table",
      elements: {
        table: {
          type: "Table",
          props: {
            dataset: "cards",
            columns: [{ field: "name", label: "Card", format: "text" }],
          },
        },
      },
    },
  },
};
