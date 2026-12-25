import type { OfxPreviewResponseView } from "@/lib/api";
import { accounts } from "@/stories/fixtures";
import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn, userEvent, within } from "storybook/test";
import { OfxImportModal } from "./OfxImportModal";

const preview: OfxPreviewResponseView = {
  accountId: "acc-checking",
  bankId: "0012",
  bankAccountId: "****4821",
  currency: "USD",
  ledgerBalanceCents: 245_090,
  items: [
    {
      fitId: "fit-1",
      refNum: "88231",
      postedOn: "2026-12-16",
      amountCents: -4_210,
      memo: "CORNER MARKET VIA ESPANA",
      suggestedType: "RealExpense",
      suggestedCategory: "Groceries",
      suggestedCounterpartyType: null,
      suggestedCounterpartyAccountId: null,
      duplicateStatus: "new",
      defaultDecision: "import",
      matchedExisting: null,
    },
    {
      fitId: "fit-2",
      refNum: "88232",
      postedOn: "2026-12-15",
      amountCents: 185_000,
      memo: "PAYROLL DEPOSIT",
      suggestedType: "Income",
      suggestedCategory: "Salary",
      suggestedCounterpartyType: null,
      suggestedCounterpartyAccountId: null,
      duplicateStatus: "exact_fitid",
      defaultDecision: "skip",
      matchedExisting: {
        id: "txn-9",
        occurredOn: "2026-12-15",
        amountCents: 185_000,
        description: "Payroll Q15",
        type: "Income",
        externalFitId: "fit-2",
      },
    },
    {
      fitId: "fit-3",
      refNum: null,
      postedOn: "2026-12-14",
      amountCents: -85_662,
      memo: "PAGO TARJETA VISA PLATINUM",
      suggestedType: "Transfer",
      suggestedCategory: "Card payment",
      suggestedCounterpartyType: "CreditCard",
      suggestedCounterpartyAccountId: "acc-card",
      duplicateStatus: "potential_duplicate",
      defaultDecision: "import",
      matchedExisting: {
        id: "txn-1",
        occurredOn: "2026-12-14",
        amountCents: -85_662,
        description: "Visa Platinum payment",
        type: "Transfer",
        externalFitId: null,
      },
    },
  ],
};

const uploadStatement = async () => {
  const body = within(document.body);
  const input = await body.findByLabelText(text("ofx.fileLabel"));
  await userEvent.upload(
    input,
    new File(["OFXHEADER:100"], "statement-december.ofx", { type: "application/x-ofx" }),
  );
};

const meta = {
  title: "Organisms/OfxImportModal",
  component: OfxImportModal,
  parameters: {
    layout: "fullscreen",
    api: { "POST /api/import/ofx/preview": preview },
  },
  args: {
    accounts,
    onClose: fn(),
    onImported: fn(async () => {}),
  },
} satisfies Meta<typeof OfxImportModal>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EmptyStatement: Story = {};

export const WithPreview: Story = {
  play: uploadStatement,
};

export const SingleAccount: Story = {
  args: { accounts: accounts.slice(0, 1) },
};
