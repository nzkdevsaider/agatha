import type { ObligationView } from "@/lib/api";
import { TODAY, accounts, obligations } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { PayDialog } from "./PayDialog";

const [rent, power, internet, visaPayment] = obligations as [
  ObligationView,
  ObligationView,
  ObligationView,
  ObligationView,
];

const meta = {
  title: "Organisms/Obligations/PayDialog",
  component: PayDialog,
  parameters: { layout: "fullscreen" },
  args: {
    obligation: power,
    accounts,
    today: TODAY,
    receipt: undefined,
    onClose: fn(),
    onPaid: fn(async () => {}),
  },
} satisfies Meta<typeof PayDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithAttachedReceipt: Story = {
  args: { receipt: { id: "rcpt-2", name: "naturgy-december-invoice.pdf" } },
};

export const CardPayment: Story = {
  args: {
    obligation: {
      ...visaPayment,
      status: "Due",
      actualCents: null,
      hasReceipt: false,
      receiptId: null,
      transactionId: null,
      paidOn: null,
    },
  },
};

export const GracePeriod: Story = {
  args: { obligation: internet },
};

export const LongNameLargeAmount: Story = {
  args: {
    obligation: {
      ...rent,
      name: "Quarterly property management association fee including special assessment",
      expectedCents: 98_765_432,
    },
  },
};
