import type { Meta, StoryObj } from "@storybook/react-vite";
import type { MetricEvaluation } from "../../../core/dashboard";
import { MetricFormula, MismatchBadge, Sources } from "./FormulaMath";

const freeCash: MetricEvaluation = {
  id: "freeCash",
  symbol: "F",
  unit: "usd",
  description: "Free cash of this cycle",
  value: 120_450,
  verified: true,
  expr: {
    kind: "op",
    op: "−",
    args: [
      { kind: "term", id: "checking" },
      { kind: "term", id: "reserve" },
      { kind: "term", id: "unpaid" },
    ],
  },
  terms: [
    {
      id: "checking",
      symbol: "C",
      unit: "usd",
      description: "Balance of the main checking account",
      sources: ["accounts"],
      value: 245_090,
    },
    {
      id: "reserve",
      symbol: "R",
      unit: "usd",
      description: "Reserved amount",
      sources: ["forecast"],
      value: 53_400,
    },
    {
      id: "unpaid",
      symbol: "U",
      unit: "usd",
      description: "Unpaid obligations",
      sources: ["obligations"],
      value: 71_240,
      items: [
        { label: "Rent", value: 95_000 },
        { label: "Electricity (Naturgy)", value: 7_845 },
      ],
    },
  ],
  text: "F = C − R − U",
};

const meta = {
  title: "Molecules/FormulaMath",
  component: MetricFormula,
  parameters: { layout: "padded" },
  args: { metric: freeCash },
  decorators: [
    (Story) => (
      <div className="max-w-md">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MetricFormula>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Unverified: Story = {
  args: { metric: { ...freeCash, verified: false, value: 99_999 } },
};

export const DailyAllowance: Story = {
  args: {
    metric: {
      id: "dailyAllowance",
      symbol: "A",
      unit: "usd",
      description: "Daily allowance",
      value: 8_030,
      verified: true,
      expr: {
        kind: "round",
        arg: {
          kind: "op",
          op: "÷",
          args: [
            { kind: "term", id: "freeCash" },
            { kind: "term", id: "remainingDays" },
          ],
        },
      },
      terms: [
        {
          id: "freeCash",
          symbol: "F",
          unit: "usd",
          description: "Free cash",
          sources: ["forecast"],
          value: 120_450,
        },
        {
          id: "remainingDays",
          symbol: "d",
          unit: "days",
          description: "Remaining days",
          sources: ["forecast"],
          value: 15,
        },
      ],
      text: "A = round(F ÷ d)",
    },
  },
};

export const SumWithoutItems: Story = {
  args: {
    metric: {
      id: "leaks",
      symbol: "L",
      unit: "usd",
      description: "Leaks",
      value: 0,
      verified: true,
      expr: { kind: "sum", id: "leakAmounts" },
      terms: [
        {
          id: "leakAmounts",
          symbol: "l",
          unit: "usd",
          description: "Amount of each detected leak",
          sources: ["leaks"],
          value: 0,
          items: [],
        },
      ],
      text: "L = Σ lᵢ",
    },
  },
};

export const MismatchBadgeUnverified: StoryObj<typeof MismatchBadge> = {
  render: () => <MismatchBadge verified={false} />,
};

export const SourcesList: StoryObj<typeof Sources> = {
  render: () => <Sources sources={["accounts", "forecast", "obligations"]} />,
};
