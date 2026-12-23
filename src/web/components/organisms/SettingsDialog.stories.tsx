import type { SettingItemView } from "@/lib/api";
import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor } from "storybook/test";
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
    onWiped: fn(),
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

export const Search: Story = {
  play: async ({ userEvent }) => {
    const search = await screen.findByRole("searchbox", { name: text("settings.search") });
    await userEvent.type(search, text("settings.item.obligations.prepareLeadDays"));
    await expect(
      screen.getByLabelText(text("settings.item.obligations.prepareLeadDays")),
    ).toBeVisible();
    await expect(screen.getByText(text("settings.item.general.privateMode"))).not.toBeVisible();
  },
};

export const NoResults: Story = {
  play: async ({ userEvent }) => {
    const search = await screen.findByRole("searchbox", { name: text("settings.search") });
    await userEvent.type(search, "zzz");
    await expect(
      screen.getByText(text("settings.noResults", { query: "zzz" })),
    ).toBeInTheDocument();
  },
};

export const InvalidValueInAnotherSection: Story = {
  play: async ({ userEvent }) => {
    const obligations = text("settings.module.obligations");
    await userEvent.click(await screen.findByRole("button", { name: obligations }));
    const lead = screen.getByLabelText(text("settings.item.obligations.prepareLeadDays"));
    await userEvent.clear(lead);
    await userEvent.type(lead, "999");
    await userEvent.click(screen.getByRole("button", { name: text("settings.module.settings") }));
    await userEvent.click(screen.getByRole("button", { name: text("settings.save") }));
    await waitFor(() => expect(lead).toHaveFocus());
  },
};

export const WipeDatabase: Story = {
  parameters: {
    api: { "/api/settings": { items }, "POST /api/database/wipe": { wiped: true } },
  },
  play: async ({ args, userEvent }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: text("settings.module.data") }),
    );
    await userEvent.click(screen.getByRole("button", { name: text("settings.data.wipe") }));
    const word = text("settings.data.word");
    const input = await screen.findByLabelText(text("settings.data.typeWord", { word }));
    const confirm = () =>
      screen.getAllByRole("button", { name: text("settings.data.wipe") }).at(-1) as HTMLElement;
    await expect(confirm()).toBeDisabled();
    await userEvent.type(input, word);
    await userEvent.click(confirm());
    await waitFor(() => expect(args.onWiped).toHaveBeenCalled());
  },
};
