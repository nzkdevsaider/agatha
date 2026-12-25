import { accounts, pendingProposal } from "@/stories/fixtures";
import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor } from "storybook/test";
import { ChatMessages } from "./ChatMessages";
import type { ChatMsg, ProposalDetails } from "./useChatSession";

const details: ProposalDetails = {
  status: "ready",
  byId: { [pendingProposal.id]: pendingProposal },
  accountNames: Object.fromEntries(accounts.map((account) => [account.id, account.name])),
};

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
    content: "Record a $42.10 grocery expense at Corner Market.",
    sentAt: "2026-12-18T15:19:40.000Z",
  },
  {
    id: "a-2",
    role: "assistant",
    content: "I staged that expense for your approval.",
    sentAt: "2026-12-18T15:20:00.000Z",
    toolsUsed: ["propose_transaction"],
    proposals: [
      {
        id: "prop-1",
        summary: "Record $42.10 grocery expense at Corner Market",
        status: "pending",
      },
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
    details,
    onReloadDetails: fn(),
    onRetry: fn(),
  },
} satisfies Meta<typeof ChatMessages>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithPendingProposal: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByText("Example Bank Checking")).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: new RegExp(`^${text("bell.reject")}`) }),
    );
    await expect(args.onDecide).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() => expect(dialog).toBeVisible());
  },
};

export const BatchProposal: Story = {
  args: {
    details: {
      ...details,
      byId: {
        [pendingProposal.id]: {
          ...pendingProposal,
          payload: {
            action: "create_transactions",
            data: {
              transactions: [
                {
                  accountId: "acc-checking",
                  amountCents: -4_210,
                  category: "Groceries",
                  description: "Corner Market",
                  occurredOn: "2026-12-18",
                },
                {
                  accountId: "acc-checking",
                  amountCents: -650,
                  category: "Food",
                  description: "Coffee",
                  occurredOn: "2026-12-17",
                },
              ],
            },
          },
        },
      },
    },
  },
};

export const LoadingDetails: Story = {
  args: { details: { status: "loading", byId: {}, accountNames: {} } },
};

export const DetailsFailed: Story = {
  args: { details: { status: "failed", byId: {}, accountNames: {} } },
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByRole("button", { name: new RegExp(`^${text("bell.accept")}`) }),
    ).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: text("ai.retry") }));
    await expect(args.onReloadDetails).toHaveBeenCalled();
  },
};

export const SendFailed: Story = {
  args: { messages: [{ ...messages[0], failed: "error" } as ChatMsg] },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: text("ai.retry") }));
    await expect(args.onRetry).toHaveBeenCalledWith("u-1");
  },
};

export const SendStopped: Story = {
  args: { messages: [{ ...messages[0], failed: "stopped" } as ChatMsg] },
};

export const DecidingProposal: Story = {
  args: { deciding: { id: "prop-1", kind: "approve" } },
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
