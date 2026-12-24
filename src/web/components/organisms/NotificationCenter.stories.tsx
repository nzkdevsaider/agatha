import { TODAY, notification } from "@/stories/fixtures";
import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn, userEvent, within } from "storybook/test";
import { NotificationCenter } from "./NotificationCenter";

const items = [
  notification(),
  notification({
    id: "ntf-2",
    kind: "card.overLimit",
    severity: "warning",
    params: { label: "Visa Platinum", debtCents: 125_000, limitCents: 100_000 },
    actions: [{ id: "open", variant: "outline", href: "#/cards" }],
    deliveredAt: "2026-12-17T13:00:00.000Z",
    readAt: "2026-12-17T15:00:00.000Z",
  }),
];

const openCenter = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  await userEvent.click(within(canvasElement).getByRole("button"));
};

const meta = {
  title: "Organisms/NotificationCenter",
  component: NotificationCenter,
  parameters: {
    layout: "fullscreen",
    api: { "/api/notifications": { items } },
  },
  decorators: [
    (Story) => (
      <div className="flex h-[40rem] justify-end p-4">
        <Story />
      </div>
    ),
  ],
  args: {
    today: TODAY,
    onMutated: fn(async () => {}),
  },
} satisfies Meta<typeof NotificationCenter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ClosedWithBadge: Story = {};

export const Open: Story = { play: openCenter };

export const OpenUnreadOnly: Story = {
  play: async (context) => {
    await openCenter(context);
    await userEvent.click(
      await within(document.body).findByRole("button", {
        name: text("notifications.filter.unread"),
      }),
    );
  },
};

export const OpenEmpty: Story = {
  parameters: { api: { "/api/notifications": { items: [] } } },
  play: openCenter,
};

export const OpenLoadFailed: Story = {
  parameters: { api: {} },
  play: openCenter,
};
