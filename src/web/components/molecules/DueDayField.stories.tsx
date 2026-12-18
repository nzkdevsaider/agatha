import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { DueDayField } from "./DueDayField";

const meta = {
  title: "Molecules/DueDayField",
  component: DueDayField,
  parameters: { layout: "padded" },
  args: {
    id: "due-day",
    label: "Due day",
    hint: "Only days that fall inside the pay cycle are allowed.",
    cycle: "Q15",
    value: "10",
    onChange: () => undefined,
  },
  render: (args) => {
    const [value, setValue] = useState(args.value);
    return (
      <div className="w-72">
        <DueDayField {...args} value={value} onChange={setValue} />
      </div>
    );
  },
} satisfies Meta<typeof DueDayField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstHalf: Story = {};

export const SecondHalf: Story = { args: { cycle: "Q30", value: "30" } };

export const ValueOutsideCycle: Story = { args: { cycle: "Q30", value: "3" } };
