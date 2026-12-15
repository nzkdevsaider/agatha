import { X } from "lucide-react";
import { useI18n } from "../../i18n";
import type { ObligationView } from "../../lib/api";
import { localizeTypeName, primaryButtonClass } from "./form";

export interface AttachedReceipt {
  id: string;
  name: string;
}

const PAID_STATUSES: ObligationView["status"][] = ["PaidUnverified", "PaidWithProof", "Reconciled"];

const STATUS_TONE: Record<ObligationView["status"], string> = {
  Upcoming: "text-muted",
  Due: "text-warning",
  GracePeriod: "text-warning",
  Overdue: "text-danger",
  PaidUnverified: "text-positive",
  PaidWithProof: "text-positive",
  Reconciled: "text-positive",
};

interface ObligationTableProps {
  items: ObligationView[];
  receipts: Record<string, AttachedReceipt>;
  uploadingId: string | null;
  onAttach: (obligation: ObligationView, file: File) => void;
  onDetach: (obligation: ObligationView) => void;
  onPay: (obligation: ObligationView) => void;
}

export function ObligationTable({
  items,
  receipts,
  uploadingId,
  onAttach,
  onDetach,
  onPay,
}: ObligationTableProps) {
  const { t, tc, money, date } = useI18n();

  function statusLabel(ob: ObligationView): string {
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
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-muted">
          <tr className="border-b border-line">
            <th scope="col" className="px-3 py-2 font-medium">
              {t("obligations.col.obligation")}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {t("obligations.col.due")}
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              {t("obligations.col.expected")}
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              {t("obligations.col.paid")}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {t("obligations.col.status")}
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              {t("obligations.col.action")}
            </th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {items.map((ob) => {
            const isPaid = PAID_STATUSES.includes(ob.status);
            const attached = receipts[ob.id];
            const isUploading = uploadingId === ob.id;
            return (
              <tr key={ob.id} className="border-b border-line last:border-b-0">
                <td className="max-w-64 px-3 py-2.5">
                  <div className="break-words font-medium">{ob.name}</div>
                  <div className="flex flex-wrap gap-x-2 text-xs text-muted">
                    <span>{localizeTypeName(t, ob.obligationTypeSlug, ob.obligationTypeName)}</span>
                    {ob.maxGraceDays > 0 && (
                      <span>{tc("obligations.graceDays", ob.maxGraceDays)}</span>
                    )}
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-muted">{date(ob.dueDate)}</td>
                <td className="px-3 py-2.5 text-right">{money(ob.expectedCents)}</td>
                <td className="px-3 py-2.5 text-right">
                  {isPaid ? (
                    money(ob.actualCents ?? ob.expectedCents)
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
                <td className={`px-3 py-2.5 ${STATUS_TONE[ob.status]}`}>{statusLabel(ob)}</td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {isPaid ? (
                      ob.receiptId ? (
                        <a
                          href={`/api/receipts/${ob.receiptId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-accent underline underline-offset-2"
                        >
                          {t("obligations.viewReceipt")}
                        </a>
                      ) : (
                        <span className="text-muted">{t("obligations.noReceipt")}</span>
                      )
                    ) : (
                      <>
                        {attached ? (
                          <span className="inline-flex min-w-0 max-w-48 items-center gap-1">
                            <span className="truncate" title={attached.name}>
                              {attached.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => onDetach(ob)}
                              aria-label={t("obligations.removeReceipt", { name: attached.name })}
                              className="shrink-0 rounded-lg p-1 text-muted hover:bg-elevated hover:text-fg"
                            >
                              <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </span>
                        ) : (
                          <label className="cursor-pointer rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm hover:bg-elevated has-[:disabled]:cursor-default has-[:disabled]:opacity-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent">
                            {isUploading
                              ? t("obligations.uploading")
                              : t("obligations.attachReceipt")}
                            <span className="sr-only"> {ob.name}</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,application/pdf"
                              className="sr-only"
                              disabled={isUploading}
                              onChange={(event) => {
                                const file = event.target.files?.[0];
                                event.target.value = "";
                                if (file) onAttach(ob, file);
                              }}
                            />
                          </label>
                        )}
                        <button
                          type="button"
                          onClick={() => onPay(ob)}
                          disabled={isUploading}
                          className={primaryButtonClass}
                        >
                          {t("obligations.markPaid")}
                          <span className="sr-only"> {ob.name}</span>
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
