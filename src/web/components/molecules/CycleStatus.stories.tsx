import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { CycleStatus } from "./CycleStatus";

const meta = {
  title: "Molecules/CycleStatus",
  component: CycleStatus,
  parameters: { layout: "padded" },
  args: {
    payCycleId: "2026-12-Q15",
    startDate: "2026-12-15",
    totalDays: 15,
    remainingDays: 11,
    obligations: [
      {
        id: "ob-rent",
        name: "Household contribution",
        dueDate: "2026-12-15",
        expectedCents: 31000,
        transactionId: "tx-rent",
        status: "PaidUnverified",
      },
      {
        id: "ob-internet",
        name: "Internet",
        dueDate: "2026-12-18",
        expectedCents: 1396,
        transactionId: "tx-internet",
        status: "PaidUnverified",
      },
      {
        id: "ob-gym",
        name: "Smart Fit Gym",
        dueDate: "2026-12-20",
        expectedCents: 2888,
        transactionId: null,
        status: "Upcoming",
      },
    ],
    movementCounts: { "2026-12-15": 9, "2026-12-16": 2, "2026-12-17": 7, "2026-12-18": 3 },
  },
} satisfies Meta<typeof CycleStatus>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MidCycle: Story = {
  play: async ({ canvas, userEvent }) => {
    const strip = canvas.getByRole("toolbar");
    await userEvent.tab();
    await expect(within(strip).getAllByRole("link")[4]).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    const dueDay = within(strip).getAllByRole("link")[5];
    await expect(dueDay).toHaveFocus();
    await expect(
      await within(document.body).findByText(
        text("cycle.obligationDue", { name: "Smart Fit Gym", amount: "$28.88" }),
      ),
    ).toBeInTheDocument();
  },
};

export const FirstDay: Story = {
  args: { remainingDays: 15, movementCounts: {} },
};

export const LastDay: Story = {
  args: { remainingDays: 1 },
};

export const MovementsUnavailable: Story = {
  args: { movementCounts: null },
};

export const SecondHalf: Story = {
  args: {
    payCycleId: "2026-12-Q30",
    startDate: "2026-12-30",
    totalDays: 16,
    remainingDays: 12,
    obligations: [],
    movementCounts: { "2026-12-30": 4, "2027-01-01": 2 },
  },
};
