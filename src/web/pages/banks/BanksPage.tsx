import { PrimaryCell } from "@/components/molecules/PrimaryCell";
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
import { type BankView, api } from "@/lib/api";
import type { ColumnDef } from "@tanstack/react-table";
import { Building2, Plus } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { BankDialog, type BankDialogTarget } from "../../components/organisms/banks/BankDialog";
import { DeleteBankDialog } from "../../components/organisms/banks/DeleteBankDialog";

async function fetchBanks() {
  return (await api.getBanks()).items;
}

export function BanksPage() {
  const { t, tc, secret } = useI18n();
  const { data: banks, error, reload } = useResource(fetchBanks, t("banks.loadFailed"));
  const [dialogTarget, setDialogTarget] = useState<BankDialogTarget | null>(null);
  const [deleting, setDeleting] = useState<BankView | null>(null);

  const toggleActive = useCallback(
    async (bank: BankView) => {
      try {
        await api.updateBank(bank.id, { isActive: !bank.isActive });
        await reload();
        toast.add({ title: t("banks.saved"), type: "success" });
      } catch (err) {
        toast.add({
          title: err instanceof Error ? err.message : t("banks.saveFailed"),
          type: "error",
        });
      }
    },
    [reload, t],
  );

  const columns = useMemo<ColumnDef<DataTableFeatures, BankView>[]>(
    () => [
      {
        id: "name",
        accessorFn: (row) => row.name,
        header: ({ column }) => <SortableHeader column={column} label={t("banks.col.name")} />,
        cell: ({ row }) => <PrimaryCell title={secret(row.original.name)} />,
      },
      {
        id: "usage",
        accessorFn: (row) => row.usageCount,
        header: ({ column }) => (
          <SortableHeader column={column} label={t("banks.col.usage")} align="end" />
        ),
        meta: { align: "end" },
        cell: ({ row }) => row.original.usageCount,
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
            <RowActions
              label={t("banks.actionsFor", { name: bank.name })}
              groups={[
                [
                  { label: t("banks.rename"), onSelect: () => setDialogTarget(bank) },
                  {
                    label: t(bank.isActive ? "banks.deactivate" : "banks.activate"),
                    onSelect: () => void toggleActive(bank),
                  },
                ],
                [
                  {
                    label: t("banks.delete"),
                    destructive: true,
                    onSelect: () => setDeleting(bank),
                  },
                ],
              ]}
            />
          );
        },
      },
    ],
    [t, toggleActive, secret],
  );

  const newButton = (
    <Button onClick={() => setDialogTarget("create")}>
      <Plus data-icon="inline-start" aria-hidden="true" />
      {t("banks.new")}
    </Button>
  );
  const activeCount = (banks ?? []).filter((item) => item.isActive).length;

  return (
    <>
      <ScreenTemplate
        title={t("nav.banks")}
        figure={String(activeCount)}
        figureLabel={tc("banks.activeLabel", activeCount)}
        actions={newButton}
        error={error}
        loading={banks === null}
        empty={
          banks?.length === 0
            ? {
                icon: Building2,
                title: t("banks.emptyTitle"),
                description: t("banks.emptyBody"),
                action: newButton,
              }
            : null
        }
      >
        <DataTable
          columns={columns}
          data={banks ?? []}
          getRowId={(row) => row.id}
          empty={null}
          pageSize={20}
        />
      </ScreenTemplate>

      <DeleteBankDialog
        key={deleting?.id ?? "closed"}
        bank={deleting}
        banks={banks ?? []}
        onClose={() => setDeleting(null)}
        onDeleted={async () => {
          setDeleting(null);
          await reload();
        }}
      />

      <BankDialog
        target={dialogTarget}
        onClose={() => setDialogTarget(null)}
        onSaved={async () => {
          setDialogTarget(null);
          await reload();
          toast.add({ title: t("banks.saved"), type: "success" });
        }}
      />
    </>
  );
}
