import type { LayoutHistoryView } from "@/lib/api";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn, userEvent, within } from "storybook/test";
import { DEFAULT_DASHBOARD_LAYOUT } from "../../../../core/dashboard";
import { LayoutHistoryDialog } from "./LayoutHistoryDialog";

const history: LayoutHistoryView = {
  current: {
    layout: DEFAULT_DASHBOARD_LAYOUT,
    savedAt: "2026-12-18T15:20:00.000Z",
    source: "ai",
  },
  items: [
    {
      layout: {
        widgets: [
          { id: "free-cash", kind: "metric", metric: "freeCash" },
          { id: "balances", kind: "section", section: "balances" },
        ],
      },
      savedAt: "2026-12-10T09:00:00.000Z",
      source: "user",
    },
    {
      layout: DEFAULT_DASHBOARD_LAYOUT,
      savedAt: null,
      source: "default",
    },
  ],
};

const openDialog = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  await userEvent.click(within(canvasElement).getByRole("button"));
};

const meta = {
  title: "Organisms/Dashboard/LayoutHistoryDialog",
  component: LayoutHistoryDialog,
  parameters: {
    layout: "fullscreen",
    api: { "/api/dashboard/layout/history": history },
  },
  args: { onRestored: fn(async () => {}) },
  play: openDialog,
} satisfies Meta<typeof LayoutHistoryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const OnlyDefaultLayout: Story = {
  parameters: {
    api: {
      "/api/dashboard/layout/history": {
        current: { layout: DEFAULT_DASHBOARD_LAYOUT, savedAt: null, source: "default" },
        items: [],
      } satisfies LayoutHistoryView,
    },
  },
};

export const LoadFailed: Story = {
  parameters: { api: {} },
};
