import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { ChatView } from "./ChatView";
import type { ChatMsg, ChatSession } from "./useChatSession";

const conversation: ChatMsg[] = [
  {
    id: "u-1",
    role: "user",
    content: "Record a $42.10 grocery expense at Riba Smith.",
    sentAt: "2026-12-18T15:19:40.000Z",
  },
  {
    id: "a-1",
    role: "assistant",
    content: "I staged that expense for your approval.",
    sentAt: "2026-12-18T15:20:00.000Z",
    proposals: [
      { id: "prop-1", summary: "Record $42.10 grocery expense at Riba Smith", status: "pending" },
    ],
  },
];

function buildSession(overrides: Partial<ChatSession>): ChatSession {
  return {
    messages: [],
    input: "",
    setInput: fn(),
    sending: false,
    deciding: null,
    error: null,
    send: fn(async () => {}),
    stop: fn(),
    decide: fn(async () => {}),
    clearHistory: fn(),
    syncProposalStatuses: fn(async () => {}),
    ...overrides,
  };
}

const meta = {
  title: "Organisms/Chat/ChatView",
  component: ChatView,
  parameters: { layout: "centered", api: { "/api/proposals/*": { items: [] } } },
  decorators: [
    (Story) => (
      <div className="flex h-[34rem] w-[25rem] flex-col overflow-hidden rounded-xl border bg-popover">
        <Story />
      </div>
    ),
  ],
  args: {
    session: buildSession({}),
    composerRef: { current: null },
  },
} satisfies Meta<typeof ChatView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const sendButton = canvas.getByRole("button", { name: text("ai.sendBtn") });
    await expect(sendButton).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(sendButton);
    await expect(args.session.send).not.toHaveBeenCalled();
  },
};

export const WithConversation: Story = {
  args: { session: buildSession({ messages: conversation }) },
};

export const Sending: Story = {
  args: {
    session: buildSession({
      messages: conversation.slice(0, 1),
      sending: true,
      input: "And what about next cycle?",
    }),
  },
};

export const WithDraft: Story = {
  args: { session: buildSession({ input: "How much did I spend on groceries this month?" }) },
  play: async ({ args, canvas, userEvent }) => {
    const sendButton = canvas.getByRole("button", { name: text("ai.sendBtn") });
    await expect(sendButton).toHaveAttribute("aria-disabled", "false");
    await userEvent.click(sendButton);
    await expect(args.session.send).toHaveBeenCalled();
  },
};

export const WithError: Story = {
  args: {
    session: buildSession({
      messages: conversation.slice(0, 1),
      error: "The language model did not answer. Check the connection settings.",
    }),
  },
};
