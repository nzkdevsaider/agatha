import { SidebarProvider } from "@/components/ui/sidebar";
import { webModules } from "@/modules/registry";
import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";
import { AppSidebar } from "./AppSidebar";

const meta = {
  title: "Organisms/AppSidebar",
  component: AppSidebar,
  parameters: { layout: "fullscreen" },
  args: {
    modules: webModules,
    activeId: "dashboard",
    onOpenSettings: fn(),
  },
  decorators: [
    (Story, { parameters }) => (
      <SidebarProvider defaultOpen={parameters.sidebarOpen ?? true}>
        <Story />
      </SidebarProvider>
    ),
  ],
} satisfies Meta<typeof AppSidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: text("settings.title") }));
    await expect(args.onOpenSettings).toHaveBeenCalledOnce();
  },
};

export const ChildRouteActive: Story = {
  args: { activeId: "banks" },
  play: async ({ canvas }) => {
    const current = canvas.getAllByRole("link").find((link) => link.ariaCurrent === "page");
    await expect(current?.getAttribute("href")).toBe("#/banks");
  },
};

export const Collapsed: Story = {
  parameters: { sidebarOpen: false },
};
