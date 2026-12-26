import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import {
  type Column,
  type ColumnDef,
  type RowData,
  type SortingState,
  columnVisibilityFeature,
  createPaginatedRowModel,
  createSortedRowModel,
  metaHelper,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { type ReactNode, useState } from "react";

export const dataTableFeatures = tableFeatures({
  columnMeta: metaHelper<{ className?: string; align?: "end" }>(),
  columnVisibilityFeature,
  rowPaginationFeature,
  rowSortingFeature,
  paginatedRowModel: createPaginatedRowModel(),
  sortedRowModel: createSortedRowModel(),
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    basic: sortFn_basic,
    datetime: sortFn_datetime,
    text: sortFn_text,
  },
});

export type DataTableFeatures = typeof dataTableFeatures;

export function SortableHeader<TData extends RowData>({
  column,
  label,
  align = "start",
}: {
  column: Column<DataTableFeatures, TData, unknown>;
  label: string;
  align?: "start" | "end";
}) {
  const sorted = column.getIsSorted();
  const Icon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn("-mx-2", align === "end" && "ml-auto flex")}
      onClick={() => column.toggleSorting(sorted === "asc")}
    >
      {label}
      <Icon data-icon="inline-end" aria-hidden="true" />
    </Button>
  );
}

function metaClassName(meta: { className?: string; align?: "end" } | undefined) {
  return cn(meta?.align === "end" && "text-right tabular-nums", meta?.className);
}

function ariaSort(sorted: false | "asc" | "desc") {
  if (sorted === "asc") return "ascending";
  if (sorted === "desc") return "descending";
  return undefined;
}

interface DataTableProps<TData extends RowData> {
  columns: ColumnDef<DataTableFeatures, TData>[];
  data: TData[];
  empty: ReactNode;
  pageSize?: number;
  initialSorting?: SortingState;
  getRowId?: (row: TData) => string;
  footer?: ReactNode;
  pageResetKey?: string | null;
}

export function DataTable<TData extends RowData>({
  columns,
  data,
  empty,
  pageSize,
  initialSorting = [],
  getRowId,
  footer,
  pageResetKey,
}: DataTableProps<TData>) {
  const { t } = useI18n();
  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: pageSize ?? Number.MAX_SAFE_INTEGER,
  });
  const [appliedResetKey, setAppliedResetKey] = useState(pageResetKey);
  if (appliedResetKey !== pageResetKey) {
    setAppliedResetKey(pageResetKey);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  }
  const table = useTable({
    features: dataTableFeatures,
    data,
    columns,
    getRowId,
    autoResetPageIndex: false,
    onSortingChange: (next) => {
      setSorting(next);
      setPagination((current) => ({ ...current, pageIndex: 0 }));
    },
    onPaginationChange: setPagination,
    state: { sorting, pagination },
  });
  const rows = table.getRowModel().rows;
  const pageCount = table.getPageCount();
  const lastPageIndex = Math.max(pageCount - 1, 0);
  if (pagination.pageIndex > lastPageIndex) {
    setPagination({ ...pagination, pageIndex: lastPageIndex });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-hidden rounded-lg border in-data-[slot=card-content]:rounded-none in-data-[slot=card-content]:border-0">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    className={metaClassName(header.column.columnDef.meta)}
                    aria-sort={ariaSort(header.column.getIsSorted())}
                  >
                    {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {rows.length ? (
              rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className={metaClassName(cell.column.columnDef.meta)}>
                      <table.FlexRender cell={cell} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="p-0">
                  {empty}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {(footer || pageCount > 1) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 text-sm text-muted-foreground">{footer}</div>
          {pageCount > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground tabular-nums">
                {t("table.page", {
                  page: pagination.pageIndex + 1,
                  total: pageCount,
                })}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => table.previousPage()}
                disabled={!table.getCanPreviousPage()}
              >
                {t("table.previous")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => table.nextPage()}
                disabled={!table.getCanNextPage()}
              >
                {t("table.next")}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
