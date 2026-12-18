import { Field, FieldLabel } from "@/components/ui/field";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { categories } from "../../stories/fixtures";
import { CategorySelect } from "./CategorySelect";

const meta = {
  title: "Molecules/CategorySelect",
  component: CategorySelect,
  parameters: { layout: "padded", api: { "/api/categories": { items: categories } } },
  args: { id: "category", value: "", onChange: () => undefined },
  render: (args) => {
    const [value, setValue] = useState(args.value);
    return (
      <Field className="w-72">
        <FieldLabel htmlFor={args.id}>Category</FieldLabel>
        <CategorySelect {...args} value={value} onChange={setValue} />
      </Field>
    );
  },
} satisfies Meta<typeof CategorySelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Selected: Story = { args: { value: "Groceries" } };

export const UnknownValue: Story = { args: { value: "Archived category" } };

export const Invalid: Story = { args: { "aria-invalid": true } };
