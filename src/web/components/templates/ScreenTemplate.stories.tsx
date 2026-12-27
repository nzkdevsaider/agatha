import { Button } from "@/components/ui/button";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Landmark } from "lucide-react";
import { ScreenTemplate } from "./ScreenTemplate";

const meta = {
  title: "Templates/ScreenTemplate",
  component: ScreenTemplate,
  parameters: { layout: "padded" },
  args: {
    title: "Accounts",
    figure: "$2,920.00",
    figureLabel: "Total balance",
    actions: <Button>New account</Button>,
    children: <p className="text-sm">Filters and table go here.</p>,
  },
} satisfies Meta<typeof ScreenTemplate>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loaded: Story = {};

export const Loading: Story = { args: { loading: true } };

export const Failed: Story = {
  args: { loading: true, error: "Oops, your accounts didn't load." },
};

export const WithoutData: Story = {
  args: {
    empty: {
      icon: Landmark,
      title: "No accounts yet",
      description: "Add the account your salary arrives in.",
      action: <Button>New account</Button>,
    },
  },
};
