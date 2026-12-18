import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { ChatMessages } from "./ChatMessages";
import type { ChatMsg } from "./useChatSession";

const messages: ChatMsg[] = [
  {
    id: "u-1",
    role: "user",
    content: "How much free cash do I have this cycle?",
    sentAt: "2026-12-16T15:00:00.000Z",
  },
  {
    id: "a-1",
    role: "assistant",
    content: "Your **Q15** free cash is **$1,204.50**.\n\n- Rent: $950.00\n- Internet: $49.99",
    sentAt: "2026-12-16T15:00:08.000Z",
    toolsUsed: ["get_dashboard"],
  },
  {
    id: "u-2",
    role: "user",
    content: "Record a $42.10 grocery expense at Riba Smith.",
    sentAt: "2026-12-18T15:19:40.000Z",
  },
  {
    id: "a-2",
    role: "assistant",
    content: "I staged that expense for your approval.",
    sentAt: "2026-12-18T15:20:00.000Z",
    toolsUsed: ["propose_transaction"],
    proposals: [
      { id: "prop-1", summary: "Record $42.10 grocery expense at Riba Smith", status: "pending" },
    ],
  },
];

const meta = {
  title: "Organisms/Chat/ChatMessages",
  component: ChatMessages,
  parameters: { layout: "centered", api: { "/api/proposals/*": { items: [] } } },
  decorators: [
    (Story) => (
      <div className="flex h-[32rem] w-[25rem] flex-col overflow-hidden rounded-xl border bg-popover">
        <Story />
      </div>
    ),
  ],
  args: {
    messages,
    onDecide: fn(),
    deciding: null,
  },
} satisfies Meta<typeof ChatMessages>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithPendingProposal: Story = {};

export const DecidingProposal: Story = {
  args: { deciding: "prop-1" },
};

export const ProposalsAlreadyDecided: Story = {
  args: {
    messages: [
      ...messages.slice(0, 3),
      {
        id: "a-3",
        role: "assistant",
        content: "Both changes were handled.",
        sentAt: "2026-12-18T15:20:00.000Z",
        proposals: [
          { id: "prop-1", summary: "Record $42.10 grocery expense", status: "approved" },
          { id: "prop-2", summary: "Rename category Groceries to Supermarket", status: "rejected" },
          { id: "prop-3", summary: "Record $15.99 streaming charge", status: "superseded" },
        ],
      },
    ],
  },
};

export const WithoutDecisionHandler: Story = {
  args: { onDecide: undefined },
};

export const LongUnbrokenMessage: Story = {
  args: {
    messages: [
      {
        id: "u-1",
        role: "user",
        content: `https://example.com/${"a".repeat(140)}`,
        sentAt: "2026-12-18T15:00:00.000Z",
      },
      {
        id: "a-1",
        role: "assistant",
        content: `That is ${"a very long answer ".repeat(30)}`,
        sentAt: "2026-12-18T15:00:10.000Z",
      },
    ],
  },
};
