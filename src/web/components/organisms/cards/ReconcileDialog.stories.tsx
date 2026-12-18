import type { CardView } from "@/lib/api";
import { cards } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { ReconcileDialog } from "./ReconcileDialog";

const [creditCard] = cards as [CardView];

const meta = {
  title: "Organisms/Cards/ReconcileDialog",
  component: ReconcileDialog,
  parameters: { layout: "fullscreen" },
  args: {
    card: creditCard,
    status: {
      accountId: "acc-card",
      name: "Visa Platinum",
      debtCents: 85_662,
      estimatedMonthlyInterestCents: 2_142,
      cycle: {
        currentStatementStart: "2026-11-29",
        currentStatementClose: "2026-12-28",
        nextPaymentDueDate: "2027-01-15",
        sameDayPaydayCollision: false,
        settlementWarningActive: false,
        daysUntilDue: 28,
      },
    },
    onClose: fn(),
    onReconciled: fn(async () => {}),
  },
} satisfies Meta<typeof ReconcileDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LargeDebt: Story = {
  args: {
    card: { ...creditCard, balanceCents: -98_765_432 },
    status: {
      accountId: "acc-card",
      name: "Visa Platinum",
      debtCents: 98_765_432,
      estimatedMonthlyInterestCents: 2_469_136,
      cycle: {
        currentStatementStart: "2026-11-29",
        currentStatementClose: "2026-12-28",
        nextPaymentDueDate: "2027-01-15",
        sameDayPaydayCollision: true,
        settlementWarningActive: true,
        daysUntilDue: 2,
      },
    },
  },
};
