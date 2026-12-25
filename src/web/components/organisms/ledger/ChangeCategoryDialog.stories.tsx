import { catalogMocks } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { ChangeCategoryDialog } from "./ChangeCategoryDialog";

const meta = {
  title: "Organisms/Ledger/ChangeCategoryDialog",
  component: ChangeCategoryDialog,
  parameters: { layout: "fullscreen", api: catalogMocks },
  args: {
    transaction: {
      id: "txn-grocery",
      accountId: "acc-checking",
      type: "RealExpense",
      amountCents: -4_210,
      category: "Groceries",
      description: "Corner Market Via Espana",
      occurredOn: "2026-12-17",
      postedOn: "2026-12-17",
      payCycleId: "2026-12-Q15",
      transferGroupId: null,
      receiptId: null,
      obligationTypeId: null,
      cardId: null,
      subscriptionId: null,
      createdAt: "2026-12-17T20:10:00.000Z",
    },
    onClose: fn(),
    onSaved: fn(async () => {}),
  },
} satisfies Meta<typeof ChangeCategoryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongDescription: Story = {
  args: {
    transaction: {
      ...meta.args.transaction,
      description:
        "ACH transfer reference 0048213377 from payroll processing batch December second half including adjustments",
      category: "Uncategorized",
    },
  },
};

export const NoCategoriesAvailable: Story = {
  parameters: { api: { ...catalogMocks, "/api/categories": { items: [] } } },
};
