import type { SettingItemView } from "@/lib/api";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { SettingsDialog } from "./SettingsDialog";

const items: SettingItemView[] = [
  {
    key: "general.locale",
    module: "settings",
    type: "select",
    value: "en",
    default: "es",
    options: ["es", "en"],
  },
  {
    key: "general.privateMode",
    module: "settings",
    type: "switch",
    value: false,
    default: false,
  },
  {
    key: "obligations.prepareLeadDays",
    module: "obligations",
    type: "number",
    value: 5,
    default: 5,
    min: 0,
    max: 30,
  },
  {
    key: "obligations.expiringLeadDays",
    module: "obligations",
    type: "number",
    value: 2,
    default: 2,
    min: 0,
    max: 30,
  },
];

const meta = {
  title: "Organisms/SettingsDialog",
  component: SettingsDialog,
  parameters: { layout: "fullscreen", api: { "/api/settings": { items } } },
  args: {
    open: true,
    onClose: fn(),
  },
} satisfies Meta<typeof SettingsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const PrivateModeEnabled: Story = {
  parameters: {
    api: {
      "/api/settings": {
        items: items.map((item) =>
          item.key === "general.privateMode" ? { ...item, value: true } : item,
        ),
      },
    },
  },
};

export const Loading: Story = {
  parameters: { api: { "/api/settings": () => new Promise(() => {}) } },
};

export const LoadFailed: Story = {
  parameters: { api: {} },
};
