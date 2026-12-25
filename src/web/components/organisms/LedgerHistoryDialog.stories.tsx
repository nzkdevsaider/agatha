import { accounts } from "@/stories/fixtures";
import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor } from "storybook/test";
import { LedgerHistoryDialog } from "./LedgerHistoryDialog";

const leg = {
  accountId: accounts[0]?.id ?? "acc-checking",
  occurredOn: "2026-12-20",
  transferGroupId: null,
};

const commits = {
  head: "a".repeat(64),
  verification: { ok: true, brokenOperationId: null, orphans: 0 },
  commits: [
    {
      operationId: "op-batch",
      hash: "a".repeat(64),
      createdAt: "2026-12-21T15:00:00.000Z",
      movements: [
        { ...leg, id: "tx-1", amountCents: -4210, description: "Corner Market" },
        { ...leg, id: "tx-2", amountCents: -650, description: "Coffee" },
      ],
    },
    {
      operationId: "op-lunch",
      hash: "b".repeat(64),
      createdAt: "2026-12-20T18:30:00.000Z",
      movements: [{ ...leg, id: "tx-3", amountCents: -900, description: "Lunch" }],
    },
  ],
};

const api = (ledger: object) => ({
  api: {
    "/api/ledger/commits": ledger,
    "/api/accounts": { items: accounts },
    "POST /api/ledger/commits/reset": { removed: 1, head: "b".repeat(64) },
  },
});

const meta = {
  title: "Organisms/LedgerHistoryDialog",
  component: LedgerHistoryDialog,
  parameters: api(commits),
  args: { onChanged: fn() },
} satisfies Meta<typeof LedgerHistoryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};

export const History: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: text("history.trigger") }));
    await expect(await screen.findByText("Corner Market, Coffee")).toBeInTheDocument();
    await expect(screen.getByText(text("history.verified"))).toBeInTheDocument();
  },
};

export const ResetToCommit: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: text("history.trigger") }));
    const resets = await screen.findAllByRole("button", { name: text("history.reset") });
    const older = resets.at(-1);
    if (older) await userEvent.click(older);
    const apply = text("history.apply.one", { count: 1 });
    await userEvent.click(screen.getByRole("button", { name: apply }));
    const dialog = await screen.findByRole("alertdialog");
    const confirm = [...dialog.querySelectorAll("button")].at(-1);
    if (confirm) await userEvent.click(confirm);
    await waitFor(() => expect(args.onChanged).toHaveBeenCalled());
  },
};

export const BrokenChain: Story = {
  parameters: api({
    ...commits,
    verification: { ok: false, brokenOperationId: "op-lunch", orphans: 0 },
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: text("history.trigger") }));
    await expect(await screen.findByText(text("history.broken"))).toBeInTheDocument();
  },
};

export const Empty: Story = {
  parameters: api({ head: null, verification: commits.verification, commits: [] }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: text("history.trigger") }));
    await expect(await screen.findByText(text("history.empty"))).toBeInTheDocument();
  },
};
