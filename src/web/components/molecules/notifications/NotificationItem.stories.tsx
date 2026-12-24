import { notification } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { NotificationItem } from "./NotificationItem";

const meta = {
  title: "Molecules/NotificationItem",
  component: NotificationItem,
  args: {
    notification: notification(),
    busyActionId: null,
    onAction: fn(),
    onMarkRead: fn(),
  },
} satisfies Meta<typeof NotificationItem>;

export default meta;
type Story = StoryObj<typeof meta>;

export const UnreadWithActions: Story = {};

export const Busy: Story = { args: { busyActionId: "pay" } };

export const Read: Story = {
  args: { notification: notification({ readAt: "2026-12-18T15:00:00.000Z" }) },
};

export const Resolved: Story = {
  args: {
    notification: notification({
      readAt: "2026-12-18T15:00:00.000Z",
      resolvedAt: "2026-12-18T15:00:00.000Z",
    }),
  },
};

export const LongContentWithThumbnail: Story = {
  args: {
    notification: notification({
      kind: "proposal.pending",
      params: { summary: "A".repeat(160) },
      thumbnailUrl: "/favicon.svg",
      actions: [{ id: "approve" }, { id: "reject", variant: "outline", confirm: true }],
      fields: [
        {
          labelKey: "notifications.field.amount",
          values: [{ format: "money", value: 99_999_999_999 }],
        },
      ],
    }),
  },
};
