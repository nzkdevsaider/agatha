import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { banks } from "../../stories/fixtures";
import { BankFilter, NO_BANK_FILTER } from "./BankFilter";

const meta = {
  title: "Molecules/BankFilter",
  component: BankFilter,
  parameters: { layout: "padded", api: { "/api/banks": { items: banks } } },
  args: { id: "bank-filter", value: null, onChange: () => undefined },
  render: (args) => {
    const [value, setValue] = useState(args.value);
    return (
      <div className="w-72">
        <BankFilter {...args} value={value} onChange={setValue} />
      </div>
    );
  },
} satisfies Meta<typeof BankFilter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const OneBank: Story = { args: { value: "Northwind" } };

export const WithoutBank: Story = { args: { value: NO_BANK_FILTER } };
