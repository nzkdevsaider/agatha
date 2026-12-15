import { Card } from "@/components/legacy-card";
import { useState } from "react";
import { useI18n } from "../i18n";
import { type DashboardView, type ObligationView, api } from "../lib/api";
import { type AttachedReceipt, ObligationTable } from "./obligations/ObligationTable";
import { PayDialog } from "./obligations/PayDialog";
import { TemplatesSection } from "./obligations/TemplatesSection";
import { ErrorAlert } from "./obligations/form";

export function CycleObligations({
  dashboard,
  onMutated,
}: {
  dashboard: DashboardView;
  onMutated: () => Promise<void>;
}) {
  const { t, money, range } = useI18n();
  const [receipts, setReceipts] = useState<Record<string, AttachedReceipt>>({});
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [paying, setPaying] = useState<ObligationView | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function attachReceipt(obligation: ObligationView, file: File) {
    setUploadingId(obligation.id);
    setError(null);
    try {
      const uploaded = await api.uploadReceipt(file);
      setReceipts((previous) => ({
        ...previous,
        [obligation.id]: { id: uploaded.id, name: uploaded.originalName || file.name },
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("obligations.uploadFailed"));
    } finally {
      setUploadingId(null);
    }
  }

  function detachReceipt(obligation: ObligationView) {
    setReceipts((previous) => {
      const { [obligation.id]: _removed, ...rest } = previous;
      return rest;
    });
  }

  async function finishPayment(obligation: ObligationView) {
    await onMutated();
    detachReceipt(obligation);
    setPaying(null);
  }

  const tableProps = {
    receipts,
    uploadingId,
    onAttach: (obligation: ObligationView, file: File) => void attachReceipt(obligation, file),
    onDetach: detachReceipt,
    onPay: setPaying,
  };

  return (
    <div className="space-y-6">
      <ErrorAlert message={error} />

      <Card>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-base font-semibold">{t("obligations.priorTitle")}</h2>
          {dashboard.pendingPreviousObligations.length > 0 && (
            <span className="text-sm tabular-nums text-warning">
              {t("obligations.priorTotal", {
                amount: money(dashboard.summary.priorCycleUnpaidCents),
              })}
            </span>
          )}
        </div>
        {dashboard.pendingPreviousObligations.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{t("obligations.priorEmpty")}</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted-foreground">{t("obligations.priorNote")}</p>
            <div className="mt-3">
              <ObligationTable items={dashboard.pendingPreviousObligations} {...tableProps} />
            </div>
          </>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 className="text-base font-semibold">{t("obligations.cycleTitle")}</h2>
            <span className="text-sm text-muted-foreground">
              {range(dashboard.window.startDate, dashboard.window.endDate)}
            </span>
          </div>
          <span className="text-sm tabular-nums text-muted-foreground">
            {t("obligations.committed", { amount: money(dashboard.summary.totalCommittedCents) })}
          </span>
        </div>
        {dashboard.obligations.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{t("obligations.empty")}</p>
        ) : (
          <div className="mt-3">
            <ObligationTable items={dashboard.obligations} {...tableProps} />
          </div>
        )}
      </Card>

      <TemplatesSection accounts={dashboard.accounts} onMutated={onMutated} />

      <PayDialog
        obligation={paying}
        accounts={dashboard.accounts}
        today={dashboard.today}
        receipt={paying ? receipts[paying.id] : undefined}
        onClose={() => setPaying(null)}
        onPaid={finishPayment}
      />
    </div>
  );
}
