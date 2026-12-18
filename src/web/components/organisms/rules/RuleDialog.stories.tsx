import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { RuleDialog } from "./RuleDialog";

const meta = {
  title: "Organisms/Rules/RuleDialog",
  component: RuleDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    rule: null,
    onClose: fn(),
    onSaved: fn(async () => {}),
  },
} satisfies Meta<typeof RuleDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Create: Story = {};

export const Edit: Story = {
  args: {
    rule: {
      id: "rule-dec",
      name: "December 15 quarantine",
      targetMonth: 12,
      targetHalf: "Q15",
      expectedCurrentCycleNetCents: 120_000,
      expectedNextCycleReserveCents: 53_400,
      releaseDay: 15,
      isActive: true,
    },
  },
};

export const InactiveWithLargeAmounts: Story = {
  args: {
    rule: {
      id: "rule-bonus",
      name: "Annual bonus reserve held back until the second half of the following year",
      targetMonth: 7,
      targetHalf: "Q30",
      expectedCurrentCycleNetCents: 987_654_321,
      expectedNextCycleReserveCents: 123_456_789,
      releaseDay: 30,
      isActive: false,
    },
  },
};
