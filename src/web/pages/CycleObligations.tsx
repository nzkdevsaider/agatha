import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { useI18n } from "@/i18n";
import { type DashboardView, type ObligationView, api } from "@/lib/api";
import { useState } from "react";
import { ObligationHistory } from "../components/organisms/obligations/ObligationHistory";
import {
  type AttachedReceipt,
  ObligationTable,
} from "../components/organisms/obligations/ObligationTable";
import { PayDialog } from "../components/organisms/obligations/PayDialog";
import { TemplatesSection } from "../components/organisms/obligations/TemplatesSection";
import { UndoPaymentDialog } from "../components/organisms/obligations/UndoPaymentDialog";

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
  const [undoing, setUndoing] = useState<ObligationView | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function refreshAfterChange() {
    await onMutated();
    setHistoryVersion((version) => version + 1);
  }

  async function attachReceiptToPaid(obligation: ObligationView, file: File) {
    setUploadingId(obligation.id);
    setError(null);
    try {
      const uploaded = await api.uploadReceipt(file);
      await api.attachObligationReceipt(obligation.id, uploaded.id);
      await refreshAfterChange();
      toast.add({ title: t("obligations.receiptAttached"), type: "success" });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("obligations.attachFailed"));
    } finally {
      setUploadingId(null);
    }
  }

  async function undoPayment(obligation: ObligationView) {
    setUndoing(null);
    setError(null);
    try {
      await api.unpayObligation(obligation.id);
      await refreshAfterChange();
      toast.add({ title: t("obligations.undoDone"), type: "success" });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("obligations.undoFailed"));
    }
  }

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
    await refreshAfterChange();
    detachReceipt(obligation);
    setPaying(null);
  }

  const tableProps = {
    receipts,
    uploadingId,
    onAttach: (obligation: ObligationView, file: File) => void attachReceipt(obligation, file),
    onDetach: detachReceipt,
    onPay: setPaying,
    onAttachPaid: (obligation: ObligationView, file: File) =>
      void attachReceiptToPaid(obligation, file),
    onUndo: setUndoing,
  };
  const priorCount = dashboard.pendingPreviousObligations.length;

  return (
    <div className="flex flex-col gap-6">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {priorCount > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>{t("obligations.priorTitle")}</h2>
            </CardTitle>
            <CardDescription>{t("obligations.priorNote")}</CardDescription>
            <CardAction className="font-medium text-sm tabular-nums">
              {t("obligations.priorTotal", {
                amount: money(dashboard.summary.priorCycleUnpaidCents),
              })}
            </CardAction>
          </CardHeader>
          <CardContent>
            <ObligationTable items={dashboard.pendingPreviousObligations} {...tableProps} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t("obligations.cycleTitle")}</h2>
          </CardTitle>
          <CardDescription className="tabular-nums">
            {range(dashboard.window.startDate, dashboard.window.endDate)}
          </CardDescription>
          <CardAction className="text-muted-foreground text-sm tabular-nums">
            {t("obligations.committed", { amount: money(dashboard.summary.totalCommittedCents) })}
          </CardAction>
        </CardHeader>
        <CardContent>
          {dashboard.obligations.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t("obligations.empty")}</p>
          ) : (
            <ObligationTable items={dashboard.obligations} {...tableProps} />
          )}
        </CardContent>
      </Card>

      <ObligationHistory
        reloadKey={historyVersion}
        currentPayCycleId={dashboard.payCycleId}
        {...tableProps}
      />

      <TemplatesSection accounts={dashboard.accounts} onMutated={onMutated} />

      <UndoPaymentDialog
        obligation={undoing}
        accounts={dashboard.accounts}
        onClose={() => setUndoing(null)}
        onConfirm={(obligation) => void undoPayment(obligation)}
      />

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
