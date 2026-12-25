import type { TransactionDetailView, TransactionRowView } from "@/lib/api";
import { accounts } from "@/stories/fixtures";
import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor, within } from "storybook/test";
import { MovementDetailDialog } from "./MovementDetailDialog";

const groceries: TransactionRowView = {
  id: "tx-groceries",
  accountId: "acc-checking",
  type: "RealExpense",
  amountCents: -4_210,
  category: "Groceries",
  description: "Corner Market groceries",
  occurredOn: "2026-12-16",
  postedOn: "2026-12-16",
  payCycleId: "2026-12-Q30",
  transferGroupId: null,
  receiptId: null,
  obligationTypeId: null,
  cardId: null,
  subscriptionId: null,
  createdAt: "2026-12-16T22:14:00.000Z",
};

const detail = (overrides: Partial<TransactionDetailView> = {}): TransactionDetailView => ({
  transaction: groceries,
  legs: [groceries],
  origin: { actor: "user:ui", proposal: null },
  ...overrides,
});

const transferOut: TransactionRowView = {
  ...groceries,
  id: "tx-transfer-out",
  type: "Transfer",
  amountCents: -50_000,
  category: "Savings",
  description: "Move to emergency savings",
  transferGroupId: "tgrp-1",
};
const transferIn: TransactionRowView = {
  ...transferOut,
  id: "tx-transfer-in",
  accountId: "acc-savings",
  amountCents: 50_000,
};

const meta = {
  title: "Organisms/Ledger/MovementDetailDialog",
  component: MovementDetailDialog,
  args: { transactionId: groceries.id, accounts, onClose: fn() },
  parameters: { api: { "/api/transactions/*": detail() } },
} satisfies Meta<typeof MovementDetailDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const expectVisibleTexts = (...texts: string[]) =>
  waitFor(async () => {
    const body = within(document.body);
    for (const value of texts) await expect(body.getByText(value)).toBeVisible();
  });

export const RecordedInTheApp: Story = {
  play: () => expectVisibleTexts(text("movement.origin.user"), "Example Bank Checking"),
};

export const ProposedByAgatha: Story = {
  parameters: {
    api: {
      "/api/transactions/*": detail({
        origin: {
          actor: "ai:gemma4",
          proposal: {
            id: "prop-1",
            source: "ai",
            modelId: "gemma4",
            summary: "Groceries at Corner Market from the chat",
          },
        },
      }),
    },
  },
  play: () =>
    expectVisibleTexts(
      text("movement.origin.ai", { model: "gemma4" }),
      "Groceries at Corner Market from the chat",
    ),
};

export const Transfer: Story = {
  args: { transactionId: transferOut.id },
  parameters: {
    api: {
      "/api/transactions/*": detail({ transaction: transferOut, legs: [transferOut, transferIn] }),
    },
  },
  play: () => expectVisibleTexts(text("movement.from"), "Emergency Savings"),
};

export const ImportedWithUnknownOrigin: Story = {
  parameters: {
    api: { "/api/transactions/*": detail({ origin: { actor: null, proposal: null } }) },
  },
};

export const LoadFailed: Story = {
  parameters: { api: { "/api/transactions/*": () => Promise.reject(new Error("offline")) } },
};
