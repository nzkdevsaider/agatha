import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { ObligationKindDialog } from "./ObligationKindDialog";

const meta = {
  title: "Organisms/Obligations/ObligationKindDialog",
  component: ObligationKindDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onClose: fn(),
    onPick: fn(),
  },
} satisfies Meta<typeof ObligationKindDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
