import { Field, FieldLabel } from "@/components/ui/field";
import { categories } from "@/stories/fixtures";
import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, screen, waitFor } from "storybook/test";
import { CategorySelect } from "./CategorySelect";

const meta = {
  title: "Organisms/CategorySelect",
  component: CategorySelect,
  parameters: {
    layout: "padded",
    api: {
      "GET /api/categories": { items: categories },
      "POST /api/categories": { ...categories[0], name: "Pets" },
    },
  },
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

export const CreatesCategory: Story = {
  play: async ({ canvas, userEvent }) => {
    const trigger = await canvas.findByRole("combobox");
    await userEvent.click(trigger);
    await userEvent.click(
      await screen.findByRole("option", { name: text("categories.createOption") }),
    );
    await userEvent.type(
      await screen.findByLabelText(text("categories.field.name")),
      "Pets{Enter}",
    );
    await waitFor(() => expect(trigger).toHaveTextContent("Pets"));
  },
};
