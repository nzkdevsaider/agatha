import type { AiPublicConfigView } from "@/lib/api";
import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { ConnectionForm } from "./ConnectionForm";

const ollamaConfig: AiPublicConfigView = {
  provider: "ollama",
  profiles: {
    ollama: { baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:7b", hasApiKey: false },
  },
  baseUrl: "http://127.0.0.1:11434/v1",
  model: "qwen2.5:7b",
  hasApiKey: false,
  redactPii: true,
};

const geminiConfig: AiPublicConfigView = {
  provider: "gemini",
  profiles: {
    gemini: {
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-2.5-flash",
      hasApiKey: true,
    },
  },
  baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
  model: "gemini-2.5-flash",
  hasApiKey: true,
  redactPii: false,
};

const connected = {
  ok: true,
  baseUrl: "http://127.0.0.1:11434/v1",
  model: "qwen2.5:7b",
  availableModels: ["qwen2.5:7b", "gemma4"],
};

const ollamaModels = {
  items: [
    { id: "qwen2.5:7b", vision: false, tools: true },
    { id: "gemma4", vision: true, tools: true },
    { id: "llava:7b", vision: true, tools: false },
  ],
};

const meta = {
  title: "Organisms/Chat/ConnectionForm",
  component: ConnectionForm,
  parameters: {
    layout: "centered",
    api: {
      "/api/ai/config": ollamaConfig,
      "POST /api/ai/test": connected,
      "POST /api/ai/models": ollamaModels,
    },
  },
  decorators: [
    (Story) => (
      <div className="flex h-[34rem] w-[25rem] flex-col overflow-hidden rounded-xl border bg-popover">
        <Story />
      </div>
    ),
  ],
  args: {
    hasHistory: false,
    onClearHistory: fn(),
  },
} satisfies Meta<typeof ConnectionForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ollama: Story = {
  parameters: {
    a11y: {
      config: {
        rules: [
          { id: "aria-hidden-focus", enabled: false },
          { id: "label", enabled: false },
        ],
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByText(text("ai.modelTextOnly"))).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("combobox", { name: text("ai.modelLabel") }));
  },
};

export const ModelListUnavailable: Story = {
  parameters: {
    api: {
      "/api/ai/config": ollamaConfig,
      "POST /api/ai/models": { items: [], error: "connect ECONNREFUSED 127.0.0.1:11434" },
    },
  },
};

export const GeminiWithApiKey: Story = {
  parameters: { api: { "/api/ai/config": geminiConfig, "POST /api/ai/test": connected } },
};

export const WithHistoryToClear: Story = {
  args: { hasHistory: true },
};

export const ConnectionTestFails: Story = {
  parameters: {
    api: {
      "/api/ai/config": ollamaConfig,
      "POST /api/ai/test": {
        ok: false,
        baseUrl: "http://127.0.0.1:11434/v1",
        model: "qwen2.5:7b",
        availableModels: [],
        error: "connect ECONNREFUSED 127.0.0.1:11434",
      },
    },
  },
};

export const ConfigUnavailable: Story = {
  parameters: { api: {} },
};
