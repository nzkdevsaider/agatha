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
  "default" | "secondary" | "destructive" | "outline"
> = {
  Upcoming: "outline",
  Due: "default",
  GracePeriod: "default",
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
        variant="outline"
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
          <Button size="sm" onClick={() => onPay(ob)} disabled={uploading}>
            {t("obligations.markPaid")}
            <span className="sr-only"> {ob.name}</span>
          </Button>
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
            <div className="flex min-w-0 flex-col gap-1 whitespace-normal">
              <span className="font-medium [overflow-wrap:anywhere]">{secret(ob.name)}</span>
              <span className="text-muted-foreground text-xs tabular-nums">
                {[
                  localizeTypeName(t, ob.obligationTypeSlug, ob.obligationTypeName),
                  showCycle ? ob.payCycleId : null,
                  date(ob.dueDate),
                  ob.maxGraceDays > 0 ? tc("obligations.graceDays", ob.maxGraceDays) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <Badge variant={STATUS_BADGE[ob.status]} className="self-start">
                {statusLabel(ob)}
              </Badge>
              <div className="pt-1 sm:hidden">{renderActions(ob, "justify-start")}</div>
            </div>
          );
        },
      },
      {
        id: "amount",
        header: () => <div className="text-right">{t("obligations.col.expected")}</div>,
        cell: ({ row }) => {
          const ob = row.original;
          const paid = PAID_STATUSES.includes(ob.status);
          return (
            <div className="text-right font-medium tabular-nums">
              {money(paid ? (ob.actualCents ?? ob.expectedCents) : ob.expectedCents)}
            </div>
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
