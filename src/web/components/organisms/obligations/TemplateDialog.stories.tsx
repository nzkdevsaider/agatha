import type { ObligationTypeView, TemplateView } from "@/lib/api";
import { accounts, cards, templates } from "@/stories/fixtures";
import { text } from "@/stories/i18n";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen } from "storybook/test";
import { TemplateDialog } from "./TemplateDialog";

const CREATED_AT = "2026-11-01T14:00:00.000Z";

const obligationTypes: ObligationTypeView[] = [
  {
    id: "type-services",
    slug: "services",
    name: "Services",
    handlerKind: "standard",
    isSystem: true,
    createdAt: CREATED_AT,
  },
  {
    id: "type-cards",
    slug: "cards",
    name: "Cards",
    handlerKind: "card",
    isSystem: true,
    createdAt: CREATED_AT,
  },
  {
    id: "type-accounts",
    slug: "accounts",
    name: "Accounts",
    handlerKind: "account",
    isSystem: true,
    createdAt: CREATED_AT,
  },
];

const [rentTemplate] = templates as [TemplateView];

const meta = {
  title: "Organisms/Obligations/TemplateDialog",
  component: TemplateDialog,
  parameters: { layout: "fullscreen" },
  args: {
    target: { createWithType: "type-services" },
    obligationTypes,
    accounts,
    cards,
    onClose: fn(),
    onSaved: fn(async () => {}),
  },
} satisfies Meta<typeof TemplateDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CreateService: Story = {};

export const CreateCardPayment: Story = {
  args: { target: { createWithType: "type-cards" } },
};

export const CreateAccountTransfer: Story = {
  args: { target: { createWithType: "type-accounts" } },
};

export const Edit: Story = {
  args: { target: { ...rentTemplate, obligationTypeId: "type-services" } },
};

export const EditAnnualLongName: Story = {
  args: {
    target: {
      ...rentTemplate,
      obligationTypeId: "type-services",
      name: "Annual vehicle registration, mandatory insurance and municipal circulation tax",
      cadence: "annual",
      dueMonth: 6,
      expectedCents: 45_000_000,
    },
  },
};

export const OffersToCreateCardsAndAccounts: Story = {
  play: async ({ userEvent }) => {
    await userEvent.click(
      await screen.findByRole("combobox", { name: text("obligations.field.paysWith") }),
    );
    for (const name of [text("cards.createOption"), text("accounts.createOption")]) {
      await expect(await screen.findByRole("option", { name })).toBeVisible();
    }
  },
};
