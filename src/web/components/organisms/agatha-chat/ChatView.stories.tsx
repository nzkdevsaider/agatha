import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { ChatView } from "./ChatView";
import type { ChatMsg, ChatSession } from "./useChatSession";

const conversation: ChatMsg[] = [
  {
    id: "u-1",
    role: "user",
    content: "Record a $42.10 grocery expense at Corner Market.",
    sentAt: "2026-12-18T15:19:40.000Z",
  },
  {
    id: "a-1",
    role: "assistant",
    content: "I staged that expense for your approval.",
    sentAt: "2026-12-18T15:20:00.000Z",
    proposals: [
      {
        id: "prop-1",
        summary: "Record $42.10 grocery expense at Corner Market",
        status: "pending",
      },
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
    details: { status: "ready", byId: {}, accountNames: {} },
    retry: fn(async () => {}),
    error: null,
    send: fn(async () => {}),
    stop: fn(),
    decide: fn(async () => {}),
    clearHistory: fn(),
    syncProposalStatuses: fn(async () => {}),
    attachments: [],
    addFiles: fn(async () => {}),
    removeAttachment: fn(),
    imagesFor: () => undefined,
    capabilities: { provider: "ollama", vision: true },
    loadCapabilities: fn(async () => {}),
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

export const ExpenseStarterDrafts: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: text("ai.starter3") }));
    await expect(args.session.setInput).toHaveBeenCalledWith(text("ai.starter3Draft"));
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

const screenshot =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='80' height='80'><rect width='80' height='80' fill='%2399a'/></svg>";

export const WithAttachment: Story = {
  args: {
    session: buildSession({
      attachments: [{ id: "image-1", name: "history.png", dataUrl: screenshot }],
      capabilities: { provider: "custom", vision: null },
    }),
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByText(text("ai.imageUnverified"))).toBeInTheDocument();
    await userEvent.click(
      canvas.getByRole("button", { name: text("ai.imageRemove", { name: "history.png" }) }),
    );
    await expect(args.session.removeAttachment).toHaveBeenCalledWith("image-1");
  },
};

export const ModelWithoutImages: Story = {
  args: { session: buildSession({ capabilities: { provider: "ollama", vision: false } }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: text("ai.imageUnsupported") })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  },
};

export const DuplicatesLeftOut: Story = {
  args: {
    session: buildSession({
      messages: [
        { ...conversation[0], content: "Record these.", imageCount: 1 } as ChatMsg,
        {
          id: "a-2",
          role: "assistant",
          content: "Those were already registered.",
          sentAt: "2026-12-18T15:21:00.000Z",
          skippedDuplicates: [
            {
              accountId: "acc-checking",
              amountCents: -4210,
              occurredOn: "2026-12-18",
              description: "Corner Market",
              match: { description: "Corner Market", occurredOn: "2026-12-17", pending: false },
            },
          ],
        },
      ],
      imagesFor: () => [screenshot],
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(text("ai.duplicatesTitle"))).toBeInTheDocument();
  },
};
