import type { Meta, StoryObj } from "@storybook/react-vite";
import { pendingProposal } from "../../../stories/fixtures";
import { HistoryCard } from "./HistoryCard";

const meta = {
  title: "Molecules/Notifications/HistoryCard",
  component: HistoryCard,
  parameters: { layout: "padded" },
  args: { proposal: { ...pendingProposal, status: "approved" } },
  decorators: [
    (Story) => (
      <div className="max-w-md">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof HistoryCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Approved: Story = {};

export const Rejected: Story = {
  args: { proposal: { ...pendingProposal, status: "rejected" } },
};

export const Superseded: Story = {
  args: { proposal: { ...pendingProposal, status: "superseded" } },
};

export const LongSummary: Story = {
  args: {
    proposal: {
      ...pendingProposal,
      status: "approved",
      summary: `Record a grocery expense ${"split across several receipts ".repeat(6)}https://example.com/${"a".repeat(80)}`,
    },
  },
};
