import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen } from "storybook/test";
import { ConfirmDialog } from "./ConfirmDialog";

const meta = {
  title: "Molecules/ConfirmDialog",
  component: ConfirmDialog,
  args: {
    open: true,
    title: "Deactivate Video streaming?",
    description: "It stops appearing in the next cycles. Past movements stay.",
    confirmLabel: "Deactivate",
    onConfirm: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof ConfirmDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Deactivate" }));
    await expect(args.onConfirm).toHaveBeenCalledOnce();
  },
};
