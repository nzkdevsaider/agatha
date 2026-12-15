import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useI18n } from "@/i18n";
import { type DashboardView, type ObligationView, api } from "@/lib/api";
import { useState } from "react";
import { type AttachedReceipt, ObligationTable } from "./obligations/ObligationTable";
import { PayDialog } from "./obligations/PayDialog";
import { TemplatesSection } from "./obligations/TemplatesSection";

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
