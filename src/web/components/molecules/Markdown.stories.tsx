import type { Meta, StoryObj } from "@storybook/react-vite";
import { Markdown } from "./Markdown";

const meta = {
  title: "Molecules/Markdown",
  component: Markdown,
  parameters: { layout: "padded" },
} satisfies Meta<typeof Markdown>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    children:
      "Your **Q15** free cash is **$1,204.50**.\n\n- Rent: $950.00\n- Internet: $49.99\n\n| Category | Spent |\n| --- | ---: |\n| Groceries | $312.40 |\n| Entertainment | $15.99 |",
  },
};

export const LongText: Story = {
  args: {
    children: `A very long paragraph without breaks ${"to check wrapping behaviour ".repeat(30)}and an unbreakable https://example.com/${"a".repeat(120)}`,
  },
};
