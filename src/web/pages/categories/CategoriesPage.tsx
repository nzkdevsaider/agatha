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
import { type CategoryView, api } from "@/lib/api";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Tags } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import {
  CategoryDialog,
  type CategoryDialogTarget,
} from "../../components/organisms/categories/CategoryDialog";

async function fetchCategories() {
  return (await api.getCategories()).items;
}

export function CategoriesPage() {
  const { t, tc } = useI18n();
  const {
    data: categories,
    error,
    reload,
  } = useResource(fetchCategories, t("categories.loadFailed"));
  const [dialogTarget, setDialogTarget] = useState<CategoryDialogTarget | null>(null);

  const toggleActive = useCallback(
    async (category: CategoryView) => {
      try {
        await api.updateCategory(category.id, { isActive: !category.isActive });
        await reload();
        toast.add({ title: t("categories.saved"), type: "success" });
      } catch (err) {
        toast.add({
          title: err instanceof Error ? err.message : t("categories.saveFailed"),
          type: "error",
        });
      }
    },
    [reload, t],
  );

  const columns = useMemo<ColumnDef<DataTableFeatures, CategoryView>[]>(
    () => [
      {
        id: "name",
        accessorFn: (row) => row.name,
        header: ({ column }) => <SortableHeader column={column} label={t("categories.col.name")} />,
        cell: ({ row }) => <PrimaryCell title={row.original.name} />,
      },
      {
        id: "usage",
        accessorFn: (row) => row.usageCount,
        header: ({ column }) => (
          <SortableHeader column={column} label={t("categories.col.usage")} align="end" />
        ),
        meta: { align: "end" },
        cell: ({ row }) => row.original.usageCount,
      },
      {
        id: "status",
        accessorFn: (row) => row.isActive,
        header: t("categories.col.status"),
        cell: ({ row }) => (
          <Badge variant={row.original.isActive ? "secondary" : "outline"}>
            {t(row.original.isActive ? "categories.status.active" : "categories.status.inactive")}
          </Badge>
        ),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">{t("categories.col.actions")}</span>,
        cell: ({ row }) => {
          const category = row.original;
          return (
            <RowActions
              label={t("categories.actionsFor", { name: category.name })}
              groups={[
                [
                  { label: t("categories.rename"), onSelect: () => setDialogTarget(category) },
                  {
                    label: t(category.isActive ? "categories.deactivate" : "categories.activate"),
                    onSelect: () => void toggleActive(category),
                  },
                  {
                    label: t("categories.movements"),
                    href: `#/movements?category=${encodeURIComponent(category.name)}`,
                  },
                ],
              ]}
            />
          );
        },
      },
    ],
    [t, toggleActive],
  );

  const newButton = (
    <Button onClick={() => setDialogTarget("create")}>
      <Plus data-icon="inline-start" aria-hidden="true" />
      {t("categories.new")}
    </Button>
  );
  const activeCount = (categories ?? []).filter((item) => item.isActive).length;

  return (
    <>
      <ScreenTemplate
        title={t("nav.categories")}
        figure={String(activeCount)}
        figureLabel={tc("categories.activeLabel", activeCount)}
        actions={newButton}
        error={error}
        loading={categories === null}
        empty={
          categories?.length === 0
            ? {
                icon: Tags,
                title: t("categories.emptyTitle"),
                description: t("categories.emptyBody"),
                action: newButton,
              }
            : null
        }
      >
        <DataTable
          columns={columns}
          data={categories ?? []}
          getRowId={(row) => row.id}
          empty={null}
          pageSize={20}
        />
      </ScreenTemplate>

      <CategoryDialog
        target={dialogTarget}
        onClose={() => setDialogTarget(null)}
        onSaved={async () => {
          setDialogTarget(null);
          await reload();
          toast.add({ title: t("categories.saved"), type: "success" });
        }}
      />
    </>
  );
}
