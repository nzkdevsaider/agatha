import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import type { DashboardLayout } from "../../../../core/dashboard";
import { DEFAULT_DASHBOARD_LAYOUT } from "../../../../core/dashboard";
import { DashboardGrid } from "./DashboardGrid";

const WIDGET_TITLES: Record<string, string> = {
  "free-cash": "Free cash",
  "daily-allowance": "Daily allowance",
  committed: "Committed",
  balances: "Balances",
  leaks: "Leaks",
  "forecast-chart": "Forecast",
  forecast: "Forecast table",
};

function InteractiveGrid(props: Parameters<typeof DashboardGrid>[0]) {
  const [layout, setLayout] = useState(props.layout);
  return (
    <DashboardGrid
      {...props}
      layout={layout}
      onChange={(next) => {
        setLayout(next);
        props.onChange(next);
      }}
    />
  );
}

const meta = {
  title: "Organisms/Dashboard/DashboardGrid",
  component: DashboardGrid,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="p-6">
        <Story />
      </div>
    ),
  ],
  render: (args) => <InteractiveGrid {...args} />,
  args: {
    layout: DEFAULT_DASHBOARD_LAYOUT,
    editing: false,
    onChange: fn(),
    onRemove: fn(),
    onRename: fn(),
    titleOf: (widget) => WIDGET_TITLES[widget.id] ?? widget.id,
    children: (widget) => (
      <p className="p-1 text-muted-foreground text-sm">{WIDGET_TITLES[widget.id] ?? widget.id}</p>
    ),
  },
} satisfies Meta<typeof DashboardGrid>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Editing: Story = {
  args: { editing: true },
};

const singleWidgetLayout: DashboardLayout = {
  widgets: [{ id: "free-cash", kind: "metric", metric: "freeCash" }],
};

export const SingleWidget: Story = {
  args: { layout: singleWidgetLayout },
};

export const LongTitles: Story = {
  args: {
    editing: true,
    titleOf: () => "A very long widget title that has to be truncated or wrapped inside its tile",
  },
};
