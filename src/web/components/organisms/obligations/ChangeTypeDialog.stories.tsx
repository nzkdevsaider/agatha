import type { ObligationTypeView, TemplateView } from "@/lib/api";

import { accounts, cards, templates } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { ChangeTypeDialog } from "./ChangeTypeDialog";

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
  title: "Organisms/Obligations/ChangeTypeDialog",
  component: ChangeTypeDialog,
  parameters: { layout: "fullscreen" },
  args: {
    template: { ...rentTemplate, obligationTypeId: "type-services" },
    obligationTypes,
    accounts,
    cards,
    onClose: fn(),
    onChanged: fn(async () => {}),
  },
} satisfies Meta<typeof ChangeTypeDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FromServices: Story = {};

export const FromCardPayment: Story = {
  args: {
    template: {
      ...rentTemplate,
      name: "Visa Platinum payment",
      type: "Transfer",
      obligationTypeId: "type-cards",
      cardId: "card-visa",
      counterpartyAccountId: "acc-card",
    },
  },
};

export const NoActiveCards: Story = {
  args: { cards: [] },
};
