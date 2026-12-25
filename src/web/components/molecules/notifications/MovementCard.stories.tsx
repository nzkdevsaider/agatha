import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { MovementCard } from "./MovementCard";

const meta = {
  title: "Molecules/Notifications/MovementCard",
  component: MovementCard,
  parameters: { layout: "padded" },
  args: {
    summary: "Record $42.10 grocery expense at Corner Market",
    accessibleName: "grocery expense",
    rows: [
      { label: "Date", value: "2026-12-18", numeric: true },
      { label: "Account", value: "Example Bank Checking" },
      { label: "Category", value: "Groceries" },
      { label: "Amount", value: "$42.10", numeric: true },
    ],
    balanceLines: ["Example Bank Checking: $2,450.90 → $2,408.80"],
    busyKind: null,
    disabled: false,
    onApprove: fn(),
    onReject: fn(),
  },
  decorators: [
    (Story) => (
      <div className="max-w-md">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MovementCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Stale: Story = {
  args: { staleLabel: "The ledger changed after this proposal was made. Review it again." },
};

export const Approving: Story = { args: { busyKind: "approve", disabled: true } };

export const Rejecting: Story = { args: { busyKind: "reject", disabled: true } };

export const ApproveUnavailable: Story = {
  args: {
    rows: [],
    balanceLines: [],
    approveDisabled: true,
    children: <p>The movement details could not be loaded.</p>,
  },
};

export const WithoutBalances: Story = { args: { balanceLines: [] } };

export const LargeAmountAndLongText: Story = {
  args: {
    summary: `Pay a very large obligation ${"with a long description ".repeat(6)}`,
    rows: [
      { label: "Date", value: "2026-12-30", numeric: true },
      { label: "Description", value: `Annual insurance ${"premium ".repeat(20)}` },
      { label: "Amount", value: "$1,234,567.89", numeric: true },
    ],
    balanceLines: [
      "Example Bank Checking: $1,500,000.00 → $265,432.11",
      "Emergency Savings: $12,500.00 → $12,500.00",
    ],
  },
};
