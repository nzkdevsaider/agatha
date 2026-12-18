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
import { type CategoryView, api } from "@/lib/api";
import type { ColumnDef } from "@tanstack/react-table";
import { EllipsisVertical, Plus, Tags } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CategoryDialog,
  type CategoryDialogTarget,
} from "../../components/organisms/categories/CategoryDialog";

export function CategoriesPage() {
  const { t } = useI18n();
  const [categories, setCategories] = useState<CategoryView[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialogTarget, setDialogTarget] = useState<CategoryDialogTarget | null>(null);

  const load = useCallback(async () => {
    try {
      const { items } = await api.getCategories();
      setCategories(items);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t("categories.loadFailed"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleActive = useCallback(
    async (category: CategoryView) => {
      try {
        await api.updateCategory(category.id, { isActive: !category.isActive });
        await load();
        toast.add({ title: t("categories.saved"), type: "success" });
      } catch (err) {
        toast.add({
          title: err instanceof Error ? err.message : t("categories.saveFailed"),
          type: "error",
        });
      }
    },
    [load, t],
  );

  const columns = useMemo<ColumnDef<DataTableFeatures, CategoryView>[]>(
    () => [
      {
        id: "name",
        accessorFn: (row) => row.name,
        header: ({ column }) => <SortableHeader column={column} label={t("categories.col.name")} />,
        cell: ({ row }) => (
          <span className="font-medium [overflow-wrap:anywhere]">{row.original.name}</span>
        ),
      },
      {
        id: "usage",
        accessorFn: (row) => row.usageCount,
        header: ({ column }) => (
          <SortableHeader column={column} label={t("categories.col.usage")} align="end" />
        ),
        cell: ({ row }) => <div className="text-right tabular-nums">{row.original.usageCount}</div>,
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
            <div className="flex justify-end">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("categories.actionsFor", { name: category.name })}
                    />
                  }
                >
                  <EllipsisVertical aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => setDialogTarget(category)}>
                      {t("categories.rename")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => void toggleActive(category)}>
                      {t(category.isActive ? "categories.deactivate" : "categories.activate")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      render={(props) => (
                        <a
                          {...props}
                          href={`#/movements?category=${encodeURIComponent(category.name)}`}
                        />
                      )}
                    >
                      {t("categories.movements")}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      },
    ],
    [t, toggleActive],
  );

  return (
    <section aria-labelledby="categories-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="categories-title" className="font-semibold text-base">
          {t("nav.categories")}
        </h2>
        {categories && categories.length > 0 && (
          <Button onClick={() => setDialogTarget("create")}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("categories.new")}
          </Button>
        )}
      </div>

      {loadError && (
        <Alert variant="destructive">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {categories === null && !loadError && <Skeleton className="h-48 rounded-lg" />}

      {categories !== null &&
        (categories.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Tags aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{t("categories.emptyTitle")}</EmptyTitle>
              <EmptyDescription>{t("categories.emptyBody")}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button onClick={() => setDialogTarget("create")}>
                <Plus data-icon="inline-start" aria-hidden="true" />
                {t("categories.new")}
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <DataTable
            columns={columns}
            data={categories}
            getRowId={(row) => row.id}
            empty={null}
            pageSize={20}
          />
        ))}

      <CategoryDialog
        target={dialogTarget}
        onClose={() => setDialogTarget(null)}
        onSaved={async () => {
          setDialogTarget(null);
          await load();
          toast.add({ title: t("categories.saved"), type: "success" });
        }}
      />
    </section>
  );
}
