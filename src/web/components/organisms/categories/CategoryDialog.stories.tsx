import type { CategoryView } from "@/lib/api";
import { categories } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { CategoryDialog } from "./CategoryDialog";

const [groceries, , entertainment] = categories as [CategoryView, CategoryView, CategoryView];

const meta = {
  title: "Organisms/Categories/CategoryDialog",
  component: CategoryDialog,
  parameters: { layout: "fullscreen" },
  args: {
    target: "create",
    onClose: fn(),
    onSaved: fn(async () => {}),
  },
} satisfies Meta<typeof CategoryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Create: Story = {};

export const Edit: Story = {
  args: { target: groceries },
};

export const LongName: Story = {
  args: {
    target: {
      ...entertainment,
      name: "Entertainment, streaming subscriptions and other leisure activities",
    },
  },
};
