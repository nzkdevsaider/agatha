import type { ProposalChangeView } from "@/lib/api";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { ProposalDiff } from "./ProposalDiff";

const changes: ProposalChangeView[] = [
  { kind: "rename", subject: "Groceries", before: "Groceries", after: "Supermarket" },
  {
    kind: "assign",
    subject: "Corner Market Via Espana",
    before: "Uncategorized",
    after: "Supermarket",
  },
  { kind: "createBank", subject: "Northwind", before: "", after: "Northwind" },
  { kind: "balance", subject: "Example Bank Checking", before: "$2,450.90", after: "$2,408.80" },
];

const expand = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  await userEvent.click(within(canvasElement).getByRole("button"));
};

const meta = {
  title: "Organisms/Chat/ProposalDiff",
  component: ProposalDiff,
  parameters: {
    layout: "centered",
    api: { "/api/proposals/prop-1/changes": { items: changes } },
  },
  decorators: [
    (Story) => (
      <div className="w-96">
        <Story />
      </div>
    ),
  ],
  args: { proposalId: "prop-1" },
} satisfies Meta<typeof ProposalDiff>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {};

export const Expanded: Story = {
  play: expand,
};

export const LongValues: Story = {
  parameters: {
    api: {
      "/api/proposals/prop-1/changes": {
        items: [
          {
            kind: "rename",
            subject: "Entertainment, streaming subscriptions and other leisure activities",
            before: "Entertainment, streaming subscriptions and other leisure activities",
            after: `Leisure ${"and recreation ".repeat(10)}`,
          },
        ],
      },
    },
  },
  play: expand,
};

export const LoadFailed: Story = {
  parameters: { api: {} },
  play: expand,
};
