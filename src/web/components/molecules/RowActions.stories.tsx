import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen } from "storybook/test";
import { RowActions } from "./RowActions";

const onEdit = fn();

const meta = {
  title: "Molecules/RowActions",
  component: RowActions,
  args: {
    label: "Actions for General Bank",
    groups: [
      [
        { label: "Rename", onSelect: onEdit },
        { label: "View movements", href: "#/movements" },
      ],
      [{ label: "Delete", destructive: true, onSelect: fn() }],
    ],
  },
} satisfies Meta<typeof RowActions>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Actions for General Bank" }));
    await expect(await screen.findByRole("menuitem", { name: "View movements" })).toHaveAttribute(
      "href",
      "#/movements",
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    await expect(onEdit).toHaveBeenCalledOnce();
  },
};
