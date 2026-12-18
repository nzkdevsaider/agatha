import type { BankView } from "@/lib/api";
import { banks } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { DeleteBankDialog } from "./DeleteBankDialog";

const [generalBank, secondBank] = banks as [BankView, BankView];

const meta = {
  title: "Organisms/Banks/DeleteBankDialog",
  component: DeleteBankDialog,
  parameters: { layout: "fullscreen" },
  args: {
    bank: generalBank,
    banks,
    onClose: fn(),
    onDeleted: fn(async () => {}),
  },
} satisfies Meta<typeof DeleteBankDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const InUse: Story = {};

export const Unused: Story = {
  args: { bank: { ...secondBank, usageCount: 0, accountCount: 0, cardCount: 0 } },
};

export const NoOtherBanks: Story = {
  args: { banks: [generalBank] },
};
