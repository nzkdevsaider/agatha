import { BankFilter, matchesBankFilter } from "@/components/molecules/BankFilter";
import { CellDetail, PrimaryCell } from "@/components/molecules/PrimaryCell";
import { RowActions } from "@/components/molecules/RowActions";
import {
  DataTable,
  type DataTableFeatures,
  SortableHeader,
} from "@/components/organisms/data-table";
import { ScreenTemplate } from "@/components/templates/ScreenTemplate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useResource } from "@/hooks/use-resource";
import { useI18n } from "@/i18n";
import { type AccountView, api } from "@/lib/api";
import type { ColumnDef } from "@tanstack/react-table";
import { Landmark, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import {
  AccountDialog,
  type AccountDialogTarget,
} from "../../components/organisms/accounts/AccountDialog";

async function fetchAccounts() {
  const { items } = await api.getAccounts();
  return items.filter((account) => account.type !== "CreditCard");
}

interface AccountsPageProps {
  onMutated: () => Promise<void>;
}

export function AccountsPage({ onMutated }: AccountsPageProps) {
  const { t, money, secret } = useI18n();
  const { data: accounts, error, reload } = useResource(fetchAccounts, t("accounts.loadFailed"));
  const [dialogTarget, setDialogTarget] = useState<AccountDialogTarget | null>(null);
  const [bankFilter, setBankFilter] = useState<string | null>(null);

  const visibleAccounts = useMemo(
    () => (accounts ?? []).filter((account) => matchesBankFilter(account.bank, bankFilter)),
    [accounts, bankFilter],
  );

  const total = useMemo(
    () => visibleAccounts.reduce((sum, account) => sum + account.balanceCents, 0),
    [visibleAccounts],
  );

  const columns = useMemo<ColumnDef<DataTableFeatures, AccountView>[]>(() => {
    const typeLabel = (account: AccountView) =>
      t(`accounts.type.${account.type === "Savings" ? "Savings" : "Checking"}`);
    return [
      {
        id: "name",
        accessorFn: (row) => row.name,
        header: ({ column }) => <SortableHeader column={column} label={t("accounts.col.name")} />,
        cell: ({ row }) => (
          <PrimaryCell title={secret(row.original.name)}>
            <CellDetail className="sm:hidden">
              <span>{typeLabel(row.original)}</span>
              <span>{secret(row.original.bank)}</span>
              <span>{secret(row.original.accountNumber)}</span>
            </CellDetail>
          </PrimaryCell>
        ),
      },
      {
        id: "type",
        accessorFn: (row) => row.type,
        header: ({ column }) => <SortableHeader column={column} label={t("accounts.col.type")} />,
        meta: { className: "hidden sm:table-cell" },
        cell: ({ row }) => <Badge variant="secondary">{typeLabel(row.original)}</Badge>,
      },
      {
        id: "bank",
        accessorFn: (row) => row.bank ?? "",
        header: ({ column }) => <SortableHeader column={column} label={t("accounts.col.bank")} />,
        meta: { className: "hidden sm:table-cell" },
        cell: ({ row }) => secret(row.original.bank) ?? "",
      },
      {
        id: "accountNumber",
        accessorFn: (row) => row.accountNumber ?? "",
        header: t("accounts.col.number"),
        meta: { className: "hidden md:table-cell" },
        cell: ({ row }) => (
          <span className="tabular-nums">{secret(row.original.accountNumber) ?? ""}</span>
        ),
      },
      {
        id: "balance",
        accessorFn: (row) => row.balanceCents,
        header: ({ column }) => (
          <SortableHeader column={column} label={t("accounts.col.balance")} align="end" />
        ),
        meta: { align: "end" },
        cell: ({ row }) => <span className="font-medium">{money(row.original.balanceCents)}</span>,
      },
      {
        id: "actions",
        header: () => <span className="sr-only">{t("accounts.col.actions")}</span>,
        cell: ({ row }) => {
          const account = row.original;
          return (
            <RowActions
              label={t("accounts.actionsFor", { name: account.name })}
              groups={[
                [
                  { label: t("accounts.edit"), onSelect: () => setDialogTarget(account) },
                  {
                    label: t("accounts.movements"),
                    href: `#/movements?accountId=${encodeURIComponent(account.id)}`,
                  },
                ],
              ]}
            />
          );
        },
      },
    ];
  }, [money, t, secret]);

  const newButton = (
    <Button onClick={() => setDialogTarget("create")}>
      <Plus data-icon="inline-start" aria-hidden="true" />
      {t("accounts.new")}
    </Button>
  );

  return (
    <>
      <ScreenTemplate
        title={t("nav.accounts")}
        figure={money(total)}
        figureLabel={t("accounts.totalLabel")}
        actions={newButton}
        error={error}
        loading={accounts === null}
        empty={
          accounts?.length === 0
            ? {
                icon: Landmark,
                title: t("accounts.emptyTitle"),
                description: t("accounts.emptyBody"),
                action: newButton,
              }
            : null
        }
      >
        <div className="max-w-xs">
          <BankFilter id="accounts-bank-filter" value={bankFilter} onChange={setBankFilter} />
        </div>
        <DataTable
          columns={columns}
          data={visibleAccounts}
          getRowId={(row) => row.id}
          empty={<p className="p-4 text-muted-foreground text-sm">{t("banks.filter.empty")}</p>}
          pageSize={20}
          pageResetKey={bankFilter}
        />
      </ScreenTemplate>

      <AccountDialog
        target={dialogTarget}
        onClose={() => setDialogTarget(null)}
        onSaved={async () => {
          setDialogTarget(null);
          await Promise.all([reload(), onMutated()]);
          toast.add({ title: t("accounts.saved"), type: "success" });
        }}
      />
    </>
  );
}
