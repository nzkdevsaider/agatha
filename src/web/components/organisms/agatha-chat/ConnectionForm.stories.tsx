import type { AiPublicConfigView } from "@/lib/api";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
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

const meta = {
  title: "Organisms/Chat/ConnectionForm",
  component: ConnectionForm,
  parameters: {
    layout: "centered",
    api: { "/api/ai/config": ollamaConfig, "POST /api/ai/test": connected },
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

export const Ollama: Story = {};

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
