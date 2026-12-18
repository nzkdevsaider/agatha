import type { Meta, StoryObj } from "@storybook/react-vite";
import VegaChart from "./VegaChart";

const forecastRows = [
  { cycle: "2026-12-Q30", income: 1_850, committed: 1_320.5, projectedFree: 529.5 },
  { cycle: "2027-01-Q15", income: 1_850, committed: 1_104.25, projectedFree: 745.75 },
  { cycle: "2027-01-Q30", income: 1_850, committed: 1_410, projectedFree: 440 },
  { cycle: "2027-02-Q15", income: 1_850, committed: 1_980, projectedFree: -130 },
];

const meta = {
  title: "Organisms/Dashboard/VegaChart",
  component: VegaChart,
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <div style={{ width: 640 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    rows: forecastRows,
    height: 240,
    label: "Projected free cash per pay cycle",
    spec: {
      mark: { type: "bar", tooltip: true },
      encoding: {
        x: { field: "cycle", type: "ordinal", title: null, axis: { labelAngle: 0 } },
        y: { field: "projectedFree", type: "quantitative", title: "USD" },
      },
    },
  },
} satisfies Meta<typeof VegaChart>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Bar: Story = {};

export const Line: Story = {
  args: {
    spec: {
      mark: { type: "line", point: true, tooltip: true },
      encoding: {
        x: { field: "cycle", type: "ordinal", title: null, axis: { labelAngle: 0 } },
        y: { field: "projectedFree", type: "quantitative", title: "USD" },
      },
    },
  },
};

export const Donut: Story = {
  args: {
    rows: [
      { name: "Groceries", amount: 312.4 },
      { name: "Housing", amount: 950 },
      { name: "Entertainment", amount: 15.99 },
    ],
    height: 260,
    spec: {
      mark: { type: "arc", innerRadius: 50, tooltip: true },
      encoding: {
        theta: { field: "amount", type: "quantitative" },
        color: { field: "name", type: "nominal" },
      },
    },
  },
};

export const NarrowCompact: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: 260 }}>
        <Story />
      </div>
    ),
  ],
};

export const EmptyData: Story = {
  args: { rows: [] },
};

export const InvalidSpec: Story = {
  args: { spec: { mark: "not-a-mark", encoding: { x: { field: "cycle", type: "bogus" } } } },
};
