import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { FilterSelect } from "./FilterSelect";

type CycleFilter = "Q15" | "Q30";

const meta = {
  title: "Molecules/FilterSelect",
  component: FilterSelect<CycleFilter>,
  parameters: { layout: "padded" },
  args: {
    id: "cycle-filter",
    label: "Pay cycle",
    value: null,
    onChange: () => undefined,
    items: [
      { value: null, label: "All cycles" },
      { value: "Q15", label: "Q15 (1st to 15th)" },
      { value: "Q30", label: "Q30 (16th to end of month)" },
    ],
  },
  render: (args) => {
    const [value, setValue] = useState(args.value);
    return (
      <div className="w-72">
        <FilterSelect {...args} value={value} onChange={setValue} />
      </div>
    );
  },
} satisfies Meta<typeof FilterSelect<CycleFilter>>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Selected: Story = { args: { value: "Q30" } };

export const LongLabels: Story = {
  args: {
    label: "A very long filter label that keeps going to check how the field wraps",
    value: "Q15",
    items: [
      { value: null, label: "All cycles" },
      { value: "Q15", label: `Q15 ${"with a very long option label ".repeat(4)}` },
      { value: "Q30", label: "Q30" },
    ],
  },
};
