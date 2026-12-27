import { CellDetail, PrimaryCell } from "@/components/molecules/PrimaryCell";
import { DataTable, type DataTableFeatures } from "@/components/organisms/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n";
import type { ObligationView } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { ColumnDef } from "@tanstack/react-table";
import { Paperclip, Undo2, X } from "lucide-react";
import { type ReactNode, useMemo, useRef } from "react";
import { localizeTypeName } from "./form";

export interface AttachedReceipt {
  id: string;
  name: string;
}

const PAID_STATUSES: ObligationView["status"][] = ["PaidUnverified", "PaidWithProof", "Reconciled"];

const STATUS_BADGE: Record<
  ObligationView["status"],
  "secondary" | "destructive" | "warning" | null
> = {
  Upcoming: null,
  Due: "warning",
  GracePeriod: "warning",
  Overdue: "destructive",
  PaidUnverified: "secondary",
  PaidWithProof: "secondary",
  Reconciled: "secondary",
};

export interface ObligationTableProps {
  items: ObligationView[];
  receipts: Record<string, AttachedReceipt>;
  uploadingId: string | null;
  onAttach: (obligation: ObligationView, file: File) => void;
  onDetach: (obligation: ObligationView) => void;
  onPay: (obligation: ObligationView) => void;
  onAttachPaid: (obligation: ObligationView, file: File) => void;
  onUndo: (obligation: ObligationView) => void;
  showCycle?: boolean;
  footer?: ReactNode;
}

function ReceiptPicker({
  obligation,
  uploading,
  onAttach,
}: {
  obligation: ObligationView;
  uploading: boolean;
  onAttach: (obligation: ObligationView, file: File) => void;
}) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
      >
        {uploading ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <Paperclip data-icon="inline-start" aria-hidden="true" />
        )}
        {uploading ? t("obligations.uploading") : t("obligations.attachReceipt")}
        <span className="sr-only"> {obligation.name}</span>
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onAttach(obligation, file);
        }}
      />
    </>
  );
}

export function ObligationTable({
  items,
  receipts,
  uploadingId,
  onAttach,
  onDetach,
  onPay,
  onAttachPaid,
  onUndo,
  showCycle = false,
  footer,
}: ObligationTableProps) {
  const { t, tc, money, date, secret } = useI18n();

  const columns = useMemo<ColumnDef<DataTableFeatures, ObligationView>[]>(() => {
    const statusLabel = (ob: ObligationView) => {
      switch (ob.status) {
        case "GracePeriod":
          return ob.graceDaysRemaining
            ? tc("obligations.status.GracePeriod", ob.graceDaysRemaining)
            : t("obligations.status.GracePeriodToday");
        case "PaidUnverified":
        case "PaidWithProof":
          return t("obligations.status.Paid");
        default:
          return t(`obligations.status.${ob.status}`);
      }
    };
    const renderActions = (ob: ObligationView, align: string) => {
      if (PAID_STATUSES.includes(ob.status)) {
        return (
          <div className={cn("flex flex-wrap items-center gap-2", align)}>
            {ob.receiptId ? (
              <Button
                variant="link"
                size="sm"
                nativeButton={false}
                render={(props) => (
                  <a
                    {...props}
                    href={`/api/receipts/${ob.receiptId}`}
                    target="_blank"
                    rel="noreferrer"
                  />
                )}
              >
                {t("obligations.viewReceipt")}
                <span className="sr-only"> {ob.name}</span>
              </Button>
            ) : (
              <ReceiptPicker
                obligation={ob}
                uploading={uploadingId === ob.id}
                onAttach={onAttachPaid}
              />
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => onUndo(ob)}
              disabled={uploadingId === ob.id}
            >
              <Undo2 data-icon="inline-start" aria-hidden="true" />
              {t("obligations.undoPayment")}
              <span className="sr-only"> {ob.name}</span>
            </Button>
          </div>
        );
      }
      const attached = receipts[ob.id];
      const uploading = uploadingId === ob.id;
      return (
        <div className={cn("flex flex-wrap items-center gap-2", align)}>
          {attached ? (
            <span className="inline-flex min-w-0 max-w-40 items-center gap-1 text-sm">
              <span className="truncate" title={secret(attached.name)}>
                {secret(attached.name)}
              </span>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={() => onDetach(ob)}
                aria-label={t("obligations.removeReceipt", { name: attached.name })}
              >
                <X aria-hidden="true" />
              </Button>
            </span>
          ) : (
            <ReceiptPicker obligation={ob} uploading={uploading} onAttach={onAttach} />
          )}
          <Button variant="outline" size="sm" onClick={() => onPay(ob)} disabled={uploading}>
            {t("obligations.markPaid")}
            <span className="sr-only"> {ob.name}</span>
          </Button>
        </div>
      );
    };
    const renderDue = (ob: ObligationView) => {
      const badge = STATUS_BADGE[ob.status];
      const showGraceDays = ob.status === "Due" && ob.maxGraceDays > 0;
      return (
        <div className="flex flex-col items-start gap-1 whitespace-normal tabular-nums">
          <span className="flex flex-wrap items-center gap-2">
            {date(ob.dueDate)}
            {badge && <Badge variant={badge}>{statusLabel(ob)}</Badge>}
          </span>
          {(showCycle || showGraceDays) && (
            <span className="flex flex-wrap gap-x-3 text-muted-foreground text-xs">
              {showCycle && <span>{ob.payCycleId}</span>}
              {showGraceDays && <span>{tc("obligations.graceDays", ob.maxGraceDays)}</span>}
            </span>
          )}
        </div>
      );
    };
    return [
      {
        id: "obligation",
        header: t("obligations.col.obligation"),
        cell: ({ row }) => {
          const ob = row.original;
          return (
            <PrimaryCell title={secret(ob.name)}>
              <CellDetail>
                <span>{localizeTypeName(t, ob.obligationTypeSlug, ob.obligationTypeName)}</span>
              </CellDetail>
              <div className="sm:hidden">{renderDue(ob)}</div>
              <div className="pt-1 sm:hidden">{renderActions(ob, "justify-start")}</div>
            </PrimaryCell>
          );
        },
      },
      {
        id: "due",
        header: t("obligations.col.due"),
        meta: { className: "hidden sm:table-cell" },
        cell: ({ row }) => renderDue(row.original),
      },
      {
        id: "amount",
        header: t("obligations.col.expected"),
        meta: { align: "end", className: "max-sm:[&:is(td)]:align-top" },
        cell: ({ row }) => {
          const ob = row.original;
          const paid = PAID_STATUSES.includes(ob.status);
          return (
            <span className="font-medium">
              {money(paid ? (ob.actualCents ?? ob.expectedCents) : ob.expectedCents)}
            </span>
          );
        },
      },
      {
        id: "actions",
        header: () => <span className="sr-only">{t("obligations.col.action")}</span>,
        meta: { className: "hidden sm:table-cell" },
        cell: ({ row }) => renderActions(row.original, "justify-end"),
      },
    ];
  }, [
    date,
    money,
    onAttach,
    onAttachPaid,
    onDetach,
    onPay,
    onUndo,
    receipts,
    secret,
    showCycle,
    t,
    tc,
    uploadingId,
  ]);

  return (
    <DataTable
      columns={columns}
      data={items}
      getRowId={(row) => row.id}
      empty={null}
      footer={footer}
    />
  );
}
