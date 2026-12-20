import { SidebarProvider } from "@/components/ui/sidebar";
import type { TransactionRowView } from "@/lib/api";
import { webModules } from "@/modules/registry";
import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";
import { AppSidebar } from "./AppSidebar";

const MINUTE = 60_000;

const movement = (
  id: string,
  description: string,
  minutesAgo: number,
  type: TransactionRowView["type"] = "RealExpense",
): TransactionRowView => ({
  id,
  accountId: "acc-checking",
  type,
  amountCents: type === "Income" ? 150_000 : -4_210,
  category: "Groceries",
  description,
  occurredOn: "2026-12-16",
  postedOn: "2026-12-16",
  payCycleId: "2026-12-Q30",
  transferGroupId: type === "Transfer" ? `tgrp-${id}` : null,
  receiptId: null,
  obligationTypeId: null,
  cardId: null,
  subscriptionId: null,
  createdAt: new Date(Date.now() - minutesAgo * MINUTE).toISOString(),
});

const recentMovements = [
  movement("tx-1", "Riba Smith groceries", 12),
  movement("tx-2", "Salary Q15", 60 * 3, "Income"),
  movement("tx-3", "Move to emergency savings", 60 * 24 * 3, "Transfer"),
  movement("tx-4", "Quarterly property management association fee", 60 * 24 * 9),
];

const meta = {
  title: "Organisms/AppSidebar",
  component: AppSidebar,
  parameters: { layout: "fullscreen" },
  args: {
    modules: webModules,
    activeId: "dashboard",
    badges: { obligations: 3 },
    recentMovements,
    aiStatus: "Ollama (local) · gemma4",
    onNewMovement: fn(),
    onOpenMovement: fn(),
    onOpenChat: fn(),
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
    await userEvent.click(canvas.getByRole("button", { name: /Riba Smith groceries/ }));
    await expect(args.onOpenMovement).toHaveBeenCalledWith("tx-1");
    await userEvent.click(
      canvas.getByRole("button", { name: new RegExp(text("sidebar.askAgatha")) }),
    );
    await expect(args.onOpenChat).toHaveBeenCalledOnce();
  },
};

export const NewMovement: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: new RegExp(text("sidebar.newMovement")) }),
    );
    await expect(args.onNewMovement).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("n");
    await expect(args.onNewMovement).toHaveBeenCalledTimes(2);
  },
};

export const PendingObligationsBadge: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText(text("sidebar.pending.other", { count: 3 }))).toBeInTheDocument();
  },
};

export const ChildRouteActive: Story = {
  args: { activeId: "banks" },
  play: async ({ canvas }) => {
    const current = canvas.getAllByRole("link").find((link) => link.ariaCurrent === "page");
    await expect(current?.getAttribute("href")).toBe("#/banks");
  },
};

export const LoadingRecentMovements: Story = {
  args: { recentMovements: null },
};

export const NoMovementsYet: Story = {
  args: { recentMovements: [], badges: {} },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(text("sidebar.recentEmpty"))).toBeVisible();
  },
};

export const AiNotConnected: Story = {
  args: { aiStatus: null },
};

export const Collapsed: Story = {
  parameters: { sidebarOpen: false },
};
