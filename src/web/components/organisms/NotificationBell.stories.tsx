import type { AppNotificationView, ProposalView, VirtualTentativeMovementView } from "@/lib/api";
import { TODAY, catalogMocks, pendingProposal } from "@/stories/fixtures";
import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn, userEvent, within } from "storybook/test";
import { NotificationBell } from "./NotificationBell";

const stagedExpense: ProposalView = {
  ...pendingProposal,
  payload: {
    action: "create_transaction",
    data: {
      accountId: "acc-checking",
      amountCents: -4_210,
      category: "Groceries",
      description: "Riba Smith Via Espana",
      occurredOn: "2026-12-17",
    },
  },
};

const staleExpense: ProposalView = {
  ...stagedExpense,
  id: "prop-2",
  summary: "Pay $78.45 electricity bill from Banco General Checking",
  baseLedgerRevision: 10,
  preview: {
    currentLedgerRevision: 12,
    baseLedgerRevision: 10,
    isStale: true,
    beforeBalances: { "acc-checking": 245_090 },
    afterBalances: { "acc-checking": 237_245 },
    deltaBalances: { "acc-checking": -7_845 },
  },
};

const tentativeObligation: VirtualTentativeMovementView = {
  kind: "virtual_obligation",
  id: "virtual-obl-power",
  obligationId: "obl-power",
  payCycleId: "2026-12-Q15",
  source: "system_obligation",
  name: "Electricity (Naturgy)",
  summary: "Pay Electricity (Naturgy) $78.45",
  type: "RealExpense",
  category: "Utilities",
  expectedCents: 7_845,
  dueDate: "2026-12-18",
  status: "Due",
  graceDaysRemaining: null,
  accountId: "acc-checking",
  counterpartyAccountId: null,
  preview: { accountId: "acc-checking", beforeBalanceCents: 245_090, afterBalanceCents: 237_245 },
};

const alerts: AppNotificationView[] = [
  {
    id: "alert-overdue",
    module: "obligations",
    kind: "obligation.overdue",
    severity: "critical",
    on: TODAY,
    entityType: "obligation",
    entityId: "obl-internet",
    params: { name: "Internet", date: "2026-12-14" },
  },
  {
    id: "alert-limit",
    module: "cards",
    kind: "card.overLimit",
    severity: "warning",
    on: TODAY,
    entityType: "card",
    entityId: "card-visa",
    params: { label: "Visa Platinum", debtCents: 125_000, limitCents: 100_000 },
  },
];

const decidedProposals: ProposalView[] = [
  { ...stagedExpense, id: "prop-old-1", status: "approved" },
  { ...staleExpense, id: "prop-old-2", status: "rejected" },
];

const movements = (overrides: object = {}) => ({
  today: TODAY,
  virtualObligations: [tentativeObligation],
  proposals: [stagedExpense, staleExpense],
  totalCount: 3,
  ...overrides,
});

const apiWith = (movementsBody: object, notificationItems: AppNotificationView[]) => ({
  ...catalogMocks,
  "/api/tentative-movements": movementsBody,
  "/api/notifications": { today: TODAY, items: notificationItems },
  "/api/proposals": { items: decidedProposals },
});

const openBell = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  await userEvent.click(within(canvasElement).getByRole("button"));
};

const meta = {
  title: "Organisms/NotificationBell",
  component: NotificationBell,
  parameters: {
    layout: "fullscreen",
    api: apiWith(movements(), alerts),
  },
  decorators: [
    (Story) => (
      <div className="flex h-[40rem] justify-end p-4">
        <Story />
      </div>
    ),
  ],
  args: {
    badgeCount: 5,
    today: TODAY,
    onMutated: fn(async () => {}),
  },
} satisfies Meta<typeof NotificationBell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ClosedWithBadge: Story = {};

export const ClosedWithoutPending: Story = {
  args: { badgeCount: 0 },
};

export const OpenWithPendingItems: Story = {
  play: openBell,
};

export const OpenEmpty: Story = {
  args: { badgeCount: 0 },
  parameters: {
    api: apiWith(movements({ virtualObligations: [], proposals: [], totalCount: 0 }), []),
  },
  play: openBell,
};

export const OpenLoadFailed: Story = {
  parameters: { api: {} },
  play: openBell,
};

export const OpenHistory: Story = {
  play: async (context) => {
    await openBell(context);
    const toggle = await within(document.body).findByRole("button", {
      name: text("bell.historyToggle"),
    });
    await userEvent.click(toggle);
  },
};
