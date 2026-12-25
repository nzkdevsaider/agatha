import type { Meta, StoryObj } from "@storybook/react-vite";
import { AgathaMascot } from "./AgathaMascot";

const meta = {
  title: "Brand/Mascot",
  component: AgathaMascot,
  tags: ["!autodocs"],
  args: { mood: "hello", className: "size-32" },
} satisfies Meta<typeof AgathaMascot>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Hello: Story = {};
export const Listening: Story = { args: { mood: "listening" } };
export const Thinking: Story = { args: { mood: "thinking" } };
export const Happy: Story = { args: { mood: "happy" } };
