import type { CardView } from "@/lib/api";
import { accounts, cards, catalogMocks } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { CardDialog } from "./CardDialog";

const [creditCard, debitCard] = cards as [CardView, CardView];

const meta = {
  title: "Organisms/Cards/CardDialog",
  component: CardDialog,
  parameters: { layout: "fullscreen", api: catalogMocks },
  args: {
    target: "create",
    accounts,
    onClose: fn(),
    onSaved: fn(async () => {}),
  },
} satisfies Meta<typeof CardDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Create: Story = {};

export const EditCredit: Story = {
  args: { target: creditCard },
};

export const EditDebit: Story = {
  args: { target: debitCard },
};

export const ExpiredOverLimit: Story = {
  args: {
    target: {
      ...creditCard,
      isExpired: true,
      expiryMonth: 1,
      expiryYear: 2025,
      balanceCents: -1_250_000,
      credit: {
        closingDay: 28,
        dueDay: 15,
        monthlyInterestBps: 2_499,
        debtCents: 1_250_000,
        limitCents: 1_000_000,
        overLimit: true,
      },
    },
  },
};

export const NoCreditCardAccounts: Story = {
  args: { accounts: accounts.filter((account) => account.type !== "CreditCard") },
};
