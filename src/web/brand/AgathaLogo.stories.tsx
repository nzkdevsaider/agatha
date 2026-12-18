import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { AgathaMark, AgathaWordmark } from "./AgathaLogo";

const meta = {
  title: "Brand/Logo assets",
  component: AgathaWordmark,
  parameters: { layout: "centered" },
} satisfies Meta<typeof AgathaWordmark>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Wordmark: Story = {
  args: { className: "h-12" },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole("img", { name: "Agatha" })).toBeVisible();
    await expect(canvasElement.querySelectorAll("path")).toHaveLength(6);
    const paths = [...canvasElement.querySelectorAll("path")];
    await expect(paths.map((path) => getComputedStyle(path).strokeLinecap)).toEqual(
      paths.map(() => "butt"),
    );
  },
};

export const WordmarkSmall: Story = {
  name: "Wordmark at minimum size",
  args: { className: "h-5" },
};

export const WordmarkTinted: Story = {
  args: { className: "h-12 text-primary" },
};

export const Mark: Story = {
  render: () => (
    <div className="flex items-end gap-4 text-foreground">
      <AgathaMark className="h-16" />
      <AgathaMark className="h-8" />
      <AgathaMark className="h-4" />
    </div>
  ),
};
