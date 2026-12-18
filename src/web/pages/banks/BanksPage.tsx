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
  DropdownMenuSeparator,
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
import { type BankView, api } from "@/lib/api";
import type { ColumnDef } from "@tanstack/react-table";
import { Building2, EllipsisVertical, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BankDialog, type BankDialogTarget } from "../../components/organisms/banks/BankDialog";
import { DeleteBankDialog } from "../../components/organisms/banks/DeleteBankDialog";

export function BanksPage() {
  const { t, secret } = useI18n();
  const [banks, setBanks] = useState<BankView[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialogTarget, setDialogTarget] = useState<BankDialogTarget | null>(null);
  const [deleting, setDeleting] = useState<BankView | null>(null);

  const load = useCallback(async () => {
    try {
      const { items } = await api.getBanks();
      setBanks(items);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t("banks.loadFailed"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleActive = useCallback(
    async (bank: BankView) => {
      try {
        await api.updateBank(bank.id, { isActive: !bank.isActive });
        await load();
        toast.add({ title: t("banks.saved"), type: "success" });
      } catch (err) {
        toast.add({
          title: err instanceof Error ? err.message : t("banks.saveFailed"),
          type: "error",
        });
      }
    },
    [load, t],
  );

  const columns = useMemo<ColumnDef<DataTableFeatures, BankView>[]>(
    () => [
      {
        id: "name",
        accessorFn: (row) => row.name,
        header: ({ column }) => <SortableHeader column={column} label={t("banks.col.name")} />,
        cell: ({ row }) => (
          <span className="font-medium [overflow-wrap:anywhere]">{secret(row.original.name)}</span>
        ),
      },
      {
        id: "usage",
        accessorFn: (row) => row.usageCount,
        header: ({ column }) => (
          <SortableHeader column={column} label={t("banks.col.usage")} align="end" />
        ),
        cell: ({ row }) => <div className="text-right tabular-nums">{row.original.usageCount}</div>,
      },
      {
        id: "status",
        accessorFn: (row) => row.isActive,
        header: t("banks.col.status"),
        cell: ({ row }) => (
          <Badge variant={row.original.isActive ? "secondary" : "outline"}>
            {t(row.original.isActive ? "banks.status.active" : "banks.status.inactive")}
          </Badge>
        ),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">{t("banks.col.actions")}</span>,
        cell: ({ row }) => {
          const bank = row.original;
          return (
            <div className="flex justify-end">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("banks.actionsFor", { name: bank.name })}
                    />
                  }
                >
                  <EllipsisVertical aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => setDialogTarget(bank)}>
                      {t("banks.rename")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => void toggleActive(bank)}>
                      {t(bank.isActive ? "banks.deactivate" : "banks.activate")}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuItem variant="destructive" onClick={() => setDeleting(bank)}>
                      {t("banks.delete")}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      },
    ],
    [t, toggleActive, secret],
  );

  return (
    <section aria-labelledby="banks-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="banks-title" className="font-semibold text-base">
          {t("nav.banks")}
        </h2>
        {banks && banks.length > 0 && (
          <Button onClick={() => setDialogTarget("create")}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("banks.new")}
          </Button>
        )}
      </div>

      {loadError && (
        <Alert variant="destructive">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {banks === null && !loadError && <Skeleton className="h-48 rounded-lg" />}

      {banks !== null &&
        (banks.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Building2 aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{t("banks.emptyTitle")}</EmptyTitle>
              <EmptyDescription>{t("banks.emptyBody")}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button onClick={() => setDialogTarget("create")}>
                <Plus data-icon="inline-start" aria-hidden="true" />
                {t("banks.new")}
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <DataTable
            columns={columns}
            data={banks}
            getRowId={(row) => row.id}
            empty={null}
            pageSize={20}
          />
        ))}

      <DeleteBankDialog
        key={deleting?.id ?? "closed"}
        bank={deleting}
        banks={banks ?? []}
        onClose={() => setDeleting(null)}
        onDeleted={async () => {
          setDeleting(null);
          await load();
        }}
      />

      <BankDialog
        target={dialogTarget}
        onClose={() => setDialogTarget(null)}
        onSaved={async () => {
          setDialogTarget(null);
          await load();
          toast.add({ title: t("banks.saved"), type: "success" });
        }}
      />
    </section>
  );
}
