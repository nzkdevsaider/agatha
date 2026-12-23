import type { AiPublicConfigView } from "@/lib/api";
import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { ChatPanel } from "./ChatPanel";
import type { ChatMsg, ChatSession } from "./useChatSession";

const conversation: ChatMsg[] = [
  {
    id: "u-1",
    role: "user",
    content: "Rename Groceries to Supermarket.",
    sentAt: "2026-12-18T15:19:40.000Z",
  },
  {
    id: "a-1",
    role: "assistant",
    content: "I staged the rename for your approval.",
    sentAt: "2026-12-18T15:20:00.000Z",
    proposals: [
      { id: "prop-1", summary: "Rename category Groceries to Supermarket", status: "pending" },
    ],
  },
];

const config: AiPublicConfigView = {
  provider: "ollama",
  profiles: {
    ollama: { baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:7b", hasApiKey: false },
  },
  baseUrl: "http://127.0.0.1:11434/v1",
  model: "qwen2.5:7b",
  hasApiKey: false,
  redactPii: true,
};

function buildSession(messages: ChatMsg[]): ChatSession {
  return {
    messages,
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
  };
}

const meta = {
  title: "Organisms/Chat/ChatPanel",
  component: ChatPanel,
  parameters: {
    layout: "centered",
    api: { "/api/proposals/*": { items: [] }, "/api/ai/config": config },
  },
  decorators: [
    (Story) => (
      <div className="flex h-[37.5rem] w-[25rem] flex-col overflow-hidden rounded-xl border bg-popover shadow-2xl">
        <Story />
      </div>
    ),
  ],
  args: {
    title: <h2 className="font-medium text-base">Agatha</h2>,
    session: buildSession([]),
    composerRef: { current: null },
    onClose: fn(),
  },
} satisfies Meta<typeof ChatPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const Expandable: Story = {
  args: { onToggleExpanded: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: text("ai.expand") }));
    await expect(args.onToggleExpanded).toHaveBeenCalled();
  },
};

export const WithConversation: Story = {
  args: { session: buildSession(conversation) },
};
