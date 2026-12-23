import type { CardView, SubscriptionView } from "@/lib/api";
import { accounts, cards, catalogMocks, subscriptions } from "@/stories/fixtures";
import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor } from "storybook/test";
import { SubscriptionDialog } from "./SubscriptionDialog";

const [netflix] = subscriptions as [SubscriptionView];
const [firstCard] = cards as [CardView];

const meta = {
  title: "Organisms/Subscriptions/SubscriptionDialog",
  component: SubscriptionDialog,
  parameters: { layout: "fullscreen", api: catalogMocks },
  args: {
    target: "create",
    cards,
    accounts,
    onClose: fn(),
    onSaved: fn(async () => {}),
  },
} satisfies Meta<typeof SubscriptionDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Create: Story = {};

export const Edit: Story = {
  args: { target: netflix },
};

export const AnnualPaidFromAccount: Story = {
  args: {
    target: {
      ...netflix,
      name: "Annual domain and hosting renewal bundle for the family website",
      cadence: "annual",
      dueMonth: 3,
      expectedCents: 12_999_900,
      cardId: null,
      accountId: "acc-checking",
    },
  },
};

export const NoCards: Story = {
  args: { cards: [] },
};

export const CreatesCardFromPaysWith: Story = {
  parameters: {
    api: {
      ...catalogMocks,
      "POST /api/cards": { item: { ...firstCard, id: "card-new", label: "New card" } },
    },
  },
  play: async ({ userEvent }) => {
    const paysWith = await screen.findByRole("combobox", {
      name: text("subscriptions.field.paysWith"),
    });
    await userEvent.click(paysWith);
    await expect(
      await screen.findByRole("option", { name: text("accounts.createOption") }),
    ).toBeVisible();
    await userEvent.click(await screen.findByRole("option", { name: text("cards.createOption") }));
    await waitFor(async () =>
      expect(await screen.findByRole("dialog", { name: text("cards.createTitle") })).toBeVisible(),
    );
  },
};
