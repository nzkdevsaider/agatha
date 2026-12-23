import { Field, FieldLabel } from "@/components/ui/field";
import { banks } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { BankSelect } from "./BankSelect";

const meta = {
  title: "Organisms/BankSelect",
  component: BankSelect,
  parameters: { layout: "padded", api: { "/api/banks": { items: banks } } },
  args: { id: "bank", value: "", onChange: () => undefined },
  render: (args) => {
    const [value, setValue] = useState(args.value);
    return (
      <Field className="w-72">
        <FieldLabel htmlFor={args.id}>Bank</FieldLabel>
        <BankSelect {...args} value={value} onChange={setValue} />
      </Field>
    );
  },
} satisfies Meta<typeof BankSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Selected: Story = { args: { value: "Banco General" } };

export const Optional: Story = { args: { optional: true } };

export const UnknownValue: Story = { args: { value: "Legacy Bank" } };

export const Invalid: Story = { args: { "aria-invalid": true } };

export const NoBanks: Story = {
  parameters: { api: { "/api/banks": { items: [] } } },
};
