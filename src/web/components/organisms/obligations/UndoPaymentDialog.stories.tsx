import type { ObligationView } from "@/lib/api";
import { accounts, obligations } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { UndoPaymentDialog } from "./UndoPaymentDialog";

const [rent, power, internet, visaPayment] = obligations as [
  ObligationView,
  ObligationView,
  ObligationView,
  ObligationView,
];

const meta = {
  title: "Organisms/Obligations/UndoPaymentDialog",
  component: UndoPaymentDialog,
  parameters: { layout: "fullscreen" },
  args: {
    obligation: {
      ...rent,
      status: "PaidUnverified",
      actualCents: 95_000,
      paidOn: "2026-12-30",
    },
    accounts,
    onClose: fn(),
    onConfirm: fn(),
  },
} satisfies Meta<typeof UndoPaymentDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ExpensePayment: Story = {};

export const TransferPayment: Story = {
  args: { obligation: visaPayment },
};

export const LargeAmountWithoutKnownAccount: Story = {
  args: {
    obligation: {
      ...rent,
      status: "PaidUnverified",
      actualCents: 123_456_789,
      accountId: "acc-removed",
      paidOn: "2026-12-30",
    },
  },
};
