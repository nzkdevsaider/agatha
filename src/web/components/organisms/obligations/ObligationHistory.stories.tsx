import { TODAY, obligations } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { ObligationHistory } from "./ObligationHistory";

const history = (items: typeof obligations) => ({
  today: TODAY,
  totalCount: items.length,
  limit: 10,
  offset: 0,
  items,
});

const meta = {
  title: "Organisms/Obligations/ObligationHistory",
  component: ObligationHistory,
  parameters: {
    layout: "padded",
    api: { "/api/obligations/history": history(obligations) },
  },
  args: {
    reloadKey: 0,
    currentPayCycleId: "2026-12-Q15",
    receipts: {},
    uploadingId: null,
    onAttach: fn(),
    onDetach: fn(),
    onPay: fn(),
    onAttachPaid: fn(),
    onUndo: fn(),
  },
} satisfies Meta<typeof ObligationHistory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Empty: Story = {
  parameters: { api: { "/api/obligations/history": history([]) } },
};

export const Paginated: Story = {
  parameters: {
    api: {
      "/api/obligations/history": {
        ...history(obligations),
        totalCount: 37,
      },
    },
  },
};

export const LoadFailed: Story = {
  parameters: { api: {} },
};
