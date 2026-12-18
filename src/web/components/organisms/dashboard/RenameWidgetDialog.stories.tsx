import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { RenameWidgetDialog } from "./RenameWidgetDialog";

const meta = {
  title: "Organisms/Dashboard/RenameWidgetDialog",
  component: RenameWidgetDialog,
  parameters: { layout: "fullscreen" },
  args: {
    target: {
      widget: { id: "free-cash", kind: "metric", metric: "freeCash" },
      title: "Free cash",
    },
    onClose: fn(),
    onRename: fn(),
  },
} satisfies Meta<typeof RenameWidgetDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MetricWidget: Story = {};

export const SectionWidget: Story = {
  args: {
    target: {
      widget: { id: "balances", kind: "section", section: "balances" },
      title: "Balances",
    },
  },
};

export const LongTitle: Story = {
  args: {
    target: {
      widget: { id: "free-cash", kind: "metric", metric: "freeCash" },
      title: "Free cash available for the rest of this pay cycle after every committed obligation",
    },
  },
};
