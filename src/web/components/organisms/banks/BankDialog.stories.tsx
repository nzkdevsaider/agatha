import type { BankView } from "@/lib/api";
import { banks } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { BankDialog } from "./BankDialog";

const [generalBank, secondBank] = banks as [BankView, BankView];

const meta = {
  title: "Organisms/Banks/BankDialog",
  component: BankDialog,
  parameters: { layout: "fullscreen" },
  args: {
    target: "create",
    onClose: fn(),
    onSaved: fn(async () => {}),
  },
} satisfies Meta<typeof BankDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Create: Story = {};

export const Edit: Story = {
  args: { target: generalBank },
};

export const LongName: Story = {
  args: {
    target: {
      ...secondBank,
      name: "Banco Nacional de Panama Cooperative Savings and Credit Association",
    },
  },
};
