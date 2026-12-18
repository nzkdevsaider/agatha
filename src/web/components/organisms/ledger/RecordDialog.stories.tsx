import type { AccountView } from "@/lib/api";
import { TODAY, accounts, catalogMocks } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { RecordDialog } from "./RecordDialog";

const [checking] = accounts as [AccountView];

const meta = {
  title: "Organisms/Ledger/RecordDialog",
  component: RecordDialog,
  parameters: { layout: "fullscreen", api: catalogMocks },
  args: {
    open: true,
    accounts,
    today: TODAY,
    onClose: fn(),
    onRecorded: fn(async () => {}),
  },
} satisfies Meta<typeof RecordDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const SingleAccount: Story = {
  args: { accounts: [checking] },
};

export const LongAccountNames: Story = {
  args: {
    accounts: accounts.map((account) => ({
      ...account,
      name: `${account.name} with an unusually long descriptive label`,
    })),
  },
};
