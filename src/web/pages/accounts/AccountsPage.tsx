import {
  DataTable,
  type DataTableFeatures,
  SortableHeader,
} from "@/components/organisms/data-table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { useI18n } from "@/i18n";
import { type AccountView, api } from "@/lib/api";
import type { ColumnDef } from "@tanstack/react-table";
import { EllipsisVertical, Landmark, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BankFilter, matchesBankFilter } from "../../components/molecules/BankFilter";
import {
  AccountDialog,
  type AccountDialogTarget,
} from "../../components/organisms/accounts/AccountDialog";

interface AccountsPageProps {
  onMutated: () => Promise<void>;
}

export function AccountsPage({ onMutated }: AccountsPageProps) {
  const { t, money, secret } = useI18n();
  const [accounts, setAccounts] = useState<AccountView[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialogTarget, setDialogTarget] = useState<AccountDialogTarget | null>(null);
  const [bankFilter, setBankFilter] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { items } = await api.getAccounts();
      setAccounts(items.filter((account) => account.type !== "CreditCard"));
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t("accounts.loadFailed"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleAccounts = useMemo(
    () => (accounts ?? []).filter((account) => matchesBankFilter(account.bank, bankFilter)),
    [accounts, bankFilter],
  );

  const total = useMemo(
    () => visibleAccounts.reduce((sum, account) => sum + account.balanceCents, 0),
    [visibleAccounts],
  );

  const columns = useMemo<ColumnDef<DataTableFeatures, AccountView>[]>(
    () => [
      {
        id: "name",
        accessorFn: (row) => row.name,
        header: ({ column }) => <SortableHeader column={column} label={t("accounts.col.name")} />,
        cell: ({ row }) => (
          <span className="font-medium [overflow-wrap:anywhere]">{secret(row.original.name)}</span>
        ),
      },
      {
        id: "type",
        accessorFn: (row) => row.type,
        header: ({ column }) => <SortableHeader column={column} label={t("accounts.col.type")} />,
        cell: ({ row }) => (
          <Badge variant="secondary">
            {t(`accounts.type.${row.original.type === "Savings" ? "Savings" : "Checking"}`)}
          </Badge>
        ),
      },
      {
        id: "bank",
        accessorFn: (row) => row.bank ?? "",
        header: ({ column }) => <SortableHeader column={column} label={t("accounts.col.bank")} />,
        cell: ({ row }) => secret(row.original.bank) ?? "",
      },
      {
        id: "accountNumber",
        accessorFn: (row) => row.accountNumber ?? "",
        header: t("accounts.col.number"),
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
        cell: ({ row }) => (
          <div className="text-right font-medium tabular-nums">
            {money(row.original.balanceCents)}
          </div>
        ),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">{t("accounts.col.actions")}</span>,
        cell: ({ row }) => {
          const account = row.original;
          return (
            <div className="flex justify-end">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("accounts.actionsFor", { name: account.name })}
                    />
                  }
                >
                  <EllipsisVertical aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => setDialogTarget(account)}>
                      {t("accounts.edit")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      render={(props) => (
                        <a
                          {...props}
                          href={`#/movements?accountId=${encodeURIComponent(account.id)}`}
                        />
                      )}
                    >
                      {t("accounts.movements")}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      },
    ],
    [money, t, secret],
  );

  return (
    <section aria-labelledby="accounts-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="accounts-title" className="font-semibold text-base">
          {t("nav.accounts")}
        </h2>
        {accounts && accounts.length > 0 && (
          <Button onClick={() => setDialogTarget("create")}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("accounts.new")}
          </Button>
        )}
      </div>

      {loadError && (
        <Alert variant="destructive">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {accounts === null && !loadError && <Skeleton className="h-48 rounded-lg" />}

      {accounts !== null &&
        (accounts.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Landmark aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{t("accounts.emptyTitle")}</EmptyTitle>
              <EmptyDescription>{t("accounts.emptyBody")}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button onClick={() => setDialogTarget("create")}>
                <Plus data-icon="inline-start" aria-hidden="true" />
                {t("accounts.new")}
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <>
            <div className="max-w-xs">
              <BankFilter id="accounts-bank-filter" value={bankFilter} onChange={setBankFilter} />
            </div>
            <DataTable
              columns={columns}
              data={visibleAccounts}
              getRowId={(row) => row.id}
              empty={<p className="p-4 text-muted-foreground text-sm">{t("banks.filter.empty")}</p>}
              pageSize={20}
              footer={
                <span className="font-medium tabular-nums">
                  {t("accounts.total", { amount: money(total) })}
                </span>
              }
            />
          </>
        ))}

      <AccountDialog
        target={dialogTarget}
        onClose={() => setDialogTarget(null)}
        onSaved={async () => {
          setDialogTarget(null);
          await Promise.all([load(), onMutated()]);
          toast.add({ title: t("accounts.saved"), type: "success" });
        }}
      />
    </section>
  );
}
