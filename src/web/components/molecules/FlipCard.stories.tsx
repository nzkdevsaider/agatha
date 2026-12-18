import type { Meta, StoryObj } from "@storybook/react-vite";
import { FlipCard, WidgetIdContext } from "./FlipCard";

const meta = {
  title: "Molecules/FlipCard",
  component: FlipCard,
  parameters: { layout: "padded" },
  args: {
    title: "Free cash",
    front: <p className="font-semibold text-3xl tabular-nums">$1,204.50</p>,
    back: (
      <p className="text-muted-foreground text-sm">
        Checking balance minus the reserve and the unpaid obligations of this cycle.
      </p>
    ),
  },
  decorators: [
    (Story) => (
      <div className="h-56 w-80">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FlipCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithAskAgatha: Story = {
  decorators: [
    (Story) => (
      <WidgetIdContext.Provider value="widget-free-cash">
        <Story />
      </WidgetIdContext.Provider>
    ),
  ],
};

export const LongTitleAndAmount: Story = {
  args: {
    title: "Projected debt across every credit card including supplementary cards",
    front: <p className="font-semibold text-3xl tabular-nums">$12,345,678.90</p>,
  },
};
