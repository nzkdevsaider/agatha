import { subscriptions } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import {
  type CalendarMonth,
  monthCharges,
  shiftMonth,
} from "../../../../core/subscription-calendar";
import { SubscriptionCalendar } from "./SubscriptionCalendar";

const TODAY = "2026-12-17";

const meta = {
  title: "Organisms/Subscriptions/SubscriptionCalendar",
  component: SubscriptionCalendar,
  args: {
    month: { year: 2026, month: 12 },
    today: TODAY,
    charges: [],
    subscriptions,
    onPrevious: fn(),
    onNext: fn(),
  },
  render: function Render(args) {
    const [month, setMonth] = useState<CalendarMonth>(args.month);
    return (
      <div className="mx-auto max-w-md">
        <SubscriptionCalendar
          {...args}
          month={month}
          charges={monthCharges({ ...month, subscriptions, obligations: [], today: TODAY })}
          onPrevious={() => setMonth((value) => shiftMonth(value, -1))}
          onNext={() => setMonth((value) => shiftMonth(value, 1))}
        />
      </div>
    );
  },
} satisfies Meta<typeof SubscriptionCalendar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
