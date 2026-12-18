import type { ObligationView } from "@/lib/api";
import { obligations } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { ObligationTable } from "./ObligationTable";

const [rent, power, internet, visaPayment] = obligations as [
  ObligationView,
  ObligationView,
  ObligationView,
  ObligationView,
];

const meta = {
  title: "Organisms/Obligations/ObligationTable",
  component: ObligationTable,
  parameters: { layout: "padded" },
  args: {
    items: obligations,
    receipts: { "obl-visa": { id: "rcpt-1", name: "visa-statement-december.pdf" } },
    uploadingId: null,
    onAttach: fn(),
    onDetach: fn(),
    onPay: fn(),
    onAttachPaid: fn(),
    onUndo: fn(),
  },
} satisfies Meta<typeof ObligationTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithCycleColumn: Story = {
  args: { showCycle: true },
};

export const Uploading: Story = {
  args: { uploadingId: "obl-power" },
};

export const Empty: Story = {
  args: { items: [], receipts: {} },
};

export const LongNamesAndLargeAmounts: Story = {
  args: {
    items: [
      {
        ...rent,
        name: "Quarterly property management association fee including special assessment for roof repairs",
        expectedCents: 98_765_432,
      },
      { ...power, expectedCents: 1 },
    ],
    receipts: {},
  },
};

export const WithFooter: Story = {
  args: {
    footer: <p className="p-3 text-muted-foreground text-sm">Showing 4 of 4 obligations</p>,
  },
};
