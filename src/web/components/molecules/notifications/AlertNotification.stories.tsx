import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import type { AppNotificationView } from "../../../lib/api";
import { AlertNotification } from "./AlertNotification";

const base: AppNotificationView = {
  id: "ntf-1",
  module: "obligations",
  kind: "obligation.overdue",
  severity: "critical",
  on: "2026-12-18",
  entityType: "obligation",
  entityId: "obl-internet",
  params: { name: "Internet", date: "2026-12-14" },
};

const meta = {
  title: "Molecules/Notifications/AlertNotification",
  component: AlertNotification,
  parameters: { layout: "padded" },
  args: { notification: base, disabled: false, onDismiss: fn() },
  decorators: [
    (Story) => (
      <div className="max-w-md">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AlertNotification>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Critical: Story = {};

export const Warning: Story = {
  args: {
    notification: {
      ...base,
      id: "ntf-2",
      kind: "obligation.expiring",
      severity: "warning",
      params: { name: "Electricity (Naturgy)", date: "2026-12-20" },
    },
  },
};

export const Info: Story = {
  args: {
    notification: {
      ...base,
      id: "ntf-3",
      kind: "obligation.prepare",
      severity: "info",
      params: { name: "Rent", date: "2026-12-30" },
    },
  },
};

export const CardOverLimit: Story = {
  args: {
    notification: {
      ...base,
      id: "ntf-4",
      module: "cards",
      kind: "card.overLimit",
      entityType: "card",
      entityId: "card-visa",
      params: { label: "Visa Platinum", debtCents: 123_456_789, limitCents: 100_000 },
    },
  },
};

export const Dismissing: Story = { args: { disabled: true } };

export const LongName: Story = {
  args: {
    notification: {
      ...base,
      params: {
        name: `Subscription with an extremely long merchant name ${"and more words ".repeat(8)}`,
        date: "2026-12-14",
      },
    },
  },
};
