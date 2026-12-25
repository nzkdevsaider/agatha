import { Badge } from "@/components/ui/badge";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { CellDetail, PrimaryCell } from "./PrimaryCell";

const meta = {
  title: "Molecules/PrimaryCell",
  component: PrimaryCell,
  args: {
    title: "Video streaming",
    badges: <Badge variant="outline">Inactive</Badge>,
    children: (
      <CellDetail className="sm:hidden">
        <span>Monthly, day 30</span>
        <span>Sample checking</span>
      </CellDetail>
    ),
  },
} satisfies Meta<typeof PrimaryCell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongName: Story = {
  args: { title: "Gym membership with an unusually long descriptive name for wrapping" },
};
