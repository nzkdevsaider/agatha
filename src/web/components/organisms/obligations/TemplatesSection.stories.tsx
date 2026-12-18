import type { TemplateView } from "@/lib/api";
import type { ObligationTypeView } from "@/lib/api";
import { accounts, catalogMocks, templates } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { TemplatesSection } from "./TemplatesSection";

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
];

const [rentTemplate] = templates as [TemplateView];

const populatedTemplates = [
  { ...rentTemplate, obligationTypeId: "type-services" },
  {
    ...rentTemplate,
    id: "tpl-visa",
    name: "Visa Platinum payment",
    type: "Transfer" as const,
    category: "Card payment",
    expectedCents: 85_662,
    assignedCycle: "Q15" as const,
    dueDay: 15,
    obligationTypeId: "type-cards",
    cardId: "card-visa",
    counterpartyAccountId: "acc-card",
  },
  {
    ...rentTemplate,
    id: "tpl-gym",
    name: "Gym membership with an unusually long descriptive name for wrapping",
    category: "Health",
    expectedCents: 4_500,
    obligationTypeId: "type-services",
    isActive: false,
  },
];

const meta = {
  title: "Organisms/Obligations/TemplatesSection",
  component: TemplatesSection,
  parameters: {
    layout: "padded",
    api: {
      ...catalogMocks,
      "/api/obligation-types": { items: obligationTypes },
      "/api/templates": { items: populatedTemplates },
    },
  },
  args: {
    accounts,
    onMutated: fn(async () => {}),
  },
} satisfies Meta<typeof TemplatesSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Empty: Story = {
  parameters: {
    api: {
      ...catalogMocks,
      "/api/obligation-types": { items: obligationTypes },
      "/api/templates": { items: [] },
    },
  },
};

export const LoadFailed: Story = {
  parameters: { api: {} },
};
