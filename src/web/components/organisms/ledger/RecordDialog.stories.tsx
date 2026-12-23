import { type AccountView, api } from "@/lib/api";
import { useCatalogRefresh } from "@/lib/catalog-events";
import { TODAY, accounts, banks, catalogMocks } from "@/stories/fixtures";
import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useCallback, useState } from "react";
import { expect, fn, screen, waitFor, within } from "storybook/test";
import { RecordDialog } from "./RecordDialog";

const [checking] = accounts as [AccountView];
const created: AccountView = { ...checking, id: "acc-new", name: "Cash Wallet" };

function statefulMocks() {
  const list = [...accounts];
  const posted = fn();
  return {
    ...catalogMocks,
    "GET /api/accounts": () => ({ items: list }),
    "POST /api/accounts": () => {
      list.push(created);
      return created;
    },
    "POST /api/banks": { ...banks[0], name: "Banco Nuevo" },
    "POST /api/transactions": () => {
      posted();
      return {};
    },
  };
}

const meta = {
  title: "Organisms/Ledger/RecordDialog",
  component: RecordDialog,
  parameters: { layout: "fullscreen", api: catalogMocks },
  args: {
    open: true,
    accounts,
    today: TODAY,
    onClose: fn(),
    onRecorded: fn(async () => {}),
  },
  render: function Render(args) {
    const [list, setList] = useState(args.accounts);
    const reload = useCallback(async () => setList((await api.getAccounts()).items), []);
    useCatalogRefresh(reload);
    return <RecordDialog {...args} accounts={list} />;
  },
} satisfies Meta<typeof RecordDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const SingleAccount: Story = {
  args: { accounts: [checking] },
};

export const LongAccountNames: Story = {
  args: {
    accounts: accounts.map((account) => ({
      ...account,
      name: `${account.name} with an unusually long descriptive label`,
    })),
  },
};

const option = (name: string) => screen.findByRole("option", { name });
const combobox = (name: string) => screen.findByRole("combobox", { name });
const field = (name: string) => screen.findByLabelText(name);
const inDialog = async (title: string) =>
  within(await screen.findByRole("dialog", { name: title }));

export const CreatesAccountWithoutLosingTheForm: Story = {
  parameters: { api: statefulMocks() },
  play: async ({ args, userEvent }) => {
    await userEvent.type(await field(text("ledger.amountLabel")), "9.50");
    await userEvent.type(await field(text("ledger.descriptionLabel")), "Lunch");
    const account = await combobox(text("ledger.accountLabel"));
    await userEvent.click(account);
    await userEvent.click(await option(text("accounts.createOption")));
    await userEvent.click(await combobox(text("accounts.field.bank")));
    await userEvent.click(await option(text("banks.createOption")));
    const bankDialog = await inDialog(text("banks.createTitle"));
    await userEvent.type(bankDialog.getByLabelText(text("banks.field.name")), "Banco Nuevo{Enter}");
    await waitFor(async () =>
      expect(await combobox(text("accounts.field.bank"))).toHaveTextContent("Banco Nuevo"),
    );
    const accountDialog = await inDialog(text("accounts.createTitle"));
    await userEvent.type(
      accountDialog.getByLabelText(text("accounts.field.name")),
      "Cash Wallet{Enter}",
    );
    await waitFor(() => expect(account).toHaveTextContent("Cash Wallet"));
    await expect(await field(text("ledger.amountLabel"))).toHaveValue("9.50");
    await expect(await field(text("ledger.descriptionLabel"))).toHaveValue("Lunch");
    await expect(args.onRecorded).not.toHaveBeenCalled();
  },
};

export const CancellingKeepsTheAccount: Story = {
  play: async ({ userEvent }) => {
    const account = await combobox(text("ledger.accountLabel"));
    await userEvent.click(account);
    await userEvent.click(await option(text("accounts.createOption")));
    await userEvent.click(await screen.findByRole("button", { name: text("accounts.cancel") }));
    await waitFor(() => expect(account).toHaveTextContent(checking.name));
  },
};
