import type { AccountView } from "@/lib/api";
import { accounts, catalogMocks } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { AccountDialog } from "./AccountDialog";

const [checking, savings] = accounts as [AccountView, AccountView, AccountView];

const meta = {
  title: "Organisms/Accounts/AccountDialog",
  component: AccountDialog,
  parameters: { layout: "fullscreen", api: catalogMocks },
  args: {
    target: "create",
    onClose: fn(),
    onSaved: fn(async () => {}),
  },
} satisfies Meta<typeof AccountDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Create: Story = {};

export const Edit: Story = {
  args: { target: checking },
};

export const EditSavings: Story = {
  args: { target: savings },
};

export const LongNameAndNegativeBalance: Story = {
  args: {
    target: {
      ...checking,
      name: "Joint household checking account for recurring family expenses and shared bills",
      openingBalanceCents: -1_250_075,
    },
  },
};
