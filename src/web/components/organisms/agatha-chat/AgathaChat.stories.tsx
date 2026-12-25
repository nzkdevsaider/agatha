import { SidebarProvider } from "@/components/ui/sidebar";
import type { AiPublicConfigView } from "@/lib/api";
import { accounts, pendingProposal } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn, userEvent, within } from "storybook/test";
import { AgathaChat } from "./AgathaChat";
import type { ChatMsg } from "./useChatSession";

const CURRENT_KEY = "agatha.chat.current";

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

const history: ChatMsg[] = [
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

const seedThread = (messages: ChatMsg[]) => () => {
  localStorage.setItem(CURRENT_KEY, JSON.stringify(messages));
};

const openPanel = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  await userEvent.click(within(canvasElement).getByRole("button"));
};

const meta = {
  title: "Organisms/Chat/AgathaChat",
  component: AgathaChat,
  parameters: {
    layout: "fullscreen",
    api: {
      "/api/proposals": { items: [pendingProposal] },
      "/api/accounts": { items: accounts },
      "/api/proposals/*": { items: [] },
      "/api/ai/config": config,
      "POST /api/ai/chat": {
        reply: "Your free cash for this cycle is **$1,204.50**.",
        toolsUsed: ["get_dashboard"],
        stagedProposalIds: [],
        stagedProposals: [],
      },
    },
  },
  decorators: [
    (Story) => (
      <SidebarProvider className="h-[40rem] min-h-0">
        <Story />
      </SidebarProvider>
    ),
  ],
  loaders: [seedThread([])],
  args: { onMutated: fn(async () => {}) },
} satisfies Meta<typeof AgathaChat>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ClosedButton: Story = {};

export const OpenEmpty: Story = {
  play: openPanel,
};

export const OpenWithHistory: Story = {
  loaders: [seedThread(history)],
  play: openPanel,
};
