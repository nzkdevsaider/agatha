import type { SettingItemView, TransactionRowView } from "@/lib/api";
import { webModules } from "@/modules/registry";
import { catalogMocks } from "@/stories/fixtures";
import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { CommandSearch } from "./CommandSearch";

const visaPayment: TransactionRowView = {
  id: "tx-visa-payment",
  accountId: "acc-checking",
  type: "Transfer",
  amountCents: -85_662,
  category: "Card payment",
  description: "Visa Platinum payment",
  occurredOn: "2026-12-14",
  postedOn: "2026-12-14",
  payCycleId: "2026-12-Q15",
  transferGroupId: "tgrp-visa",
  receiptId: null,
  obligationTypeId: "type-cards",
  cardId: "card-visa",
  subscriptionId: null,
  createdAt: "2026-12-14T15:00:00.000Z",
};

const settings: SettingItemView[] = [
  {
    key: "general.privateMode",
    module: "settings",
    type: "switch",
    value: false,
    default: false,
  },
];

const searchMocks = {
  ...catalogMocks,
  "/api/settings": { items: settings },
  "/api/transactions": (request: Request) => {
    const query = new URL(request.url).searchParams.get("q")?.toLowerCase() ?? "";
    const legs = [visaPayment, { ...visaPayment, id: "tx-visa-payment-in", amountCents: 85_662 }];
    return { total: 2, items: "visa platinum payment".includes(query) ? legs : [] };
  },
};

const meta = {
  title: "Organisms/CommandSearch",
  component: CommandSearch,
  parameters: { api: searchMocks },
  args: { modules: webModules, onOpenMovement: fn(), onOpenSetting: fn() },
} satisfies Meta<typeof CommandSearch>;

export default meta;
type Story = StoryObj<typeof meta>;

const palette = () => within(document.body);

const openWithShortcut = async () => {
  await userEvent.keyboard("{Control>}k{/Control}");
  return palette().findByRole("combobox", { name: text("search.title") });
};

export const Trigger: Story = {};

export const OpensWithCtrlK: Story = {
  play: async () => {
    await openWithShortcut();
    await expect(
      await palette().findByRole("option", { name: text("nav.categories") }),
    ).toBeInTheDocument();
  },
};

export const SearchesEverything: Story = {
  play: async ({ args }) => {
    const input = await openWithShortcut();
    await userEvent.type(input, "visa");
    const movement = await palette().findByRole("option", { name: /Visa Platinum payment/ });
    await expect(palette().getAllByRole("option", { name: /Visa Platinum payment/ })).toHaveLength(
      1,
    );
    const cards = palette().getByRole("group", { name: text("nav.cards") });
    await expect(within(cards).getByRole("option", { name: /^Visa Platinum/ })).toBeVisible();
    await userEvent.click(movement);
    await expect(args.onOpenMovement).toHaveBeenCalledWith("tx-visa-payment");
  },
};

export const IgnoresAccents: Story = {
  play: async () => {
    const input = await openWithShortcut();
    await userEvent.type(input, "GROCÉRIES");
    await expect(await palette().findByRole("option", { name: "Groceries" })).toBeVisible();
  },
};

export const CategoryOpensFilteredMovements: Story = {
  play: async () => {
    const input = await openWithShortcut();
    await userEvent.type(input, "groceries");
    await userEvent.click(await palette().findByRole("option", { name: "Groceries" }));
    await expect(window.location.hash).toBe("#/movements?category=Groceries");
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  },
};

export const OpensASetting: Story = {
  play: async ({ args }) => {
    const input = await openWithShortcut();
    await userEvent.type(input, text("settings.item.general.privateMode").slice(0, 6));
    await userEvent.keyboard("{Enter}");
    await expect(args.onOpenSetting).toHaveBeenCalledWith("general.privateMode");
  },
};

export const NoResults: Story = {
  play: async () => {
    const input = await openWithShortcut();
    await userEvent.type(input, "zzzz");
    await expect(await palette().findByText(text("search.empty"))).toBeVisible();
  },
};
