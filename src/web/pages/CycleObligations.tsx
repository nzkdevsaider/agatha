import { ScreenTemplate } from "@/components/templates/ScreenTemplate";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

const URGENCY: Partial<Record<ObligationView["status"], number>> = {
  Overdue: 0,
  GracePeriod: 1,
  Due: 2,
  Upcoming: 3,
};

function byUrgency(items: ObligationView[]) {
  return [...items].sort(
    (a, b) =>
      (URGENCY[a.status] ?? 4) - (URGENCY[b.status] ?? 4) || a.dueDate.localeCompare(b.dueDate),
  );
}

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
  const [tab, setTab] = useState(() =>
    dashboard.obligations.length + dashboard.pendingPreviousObligations.length > 0
      ? "cycle"
      : "recurring",
  );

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
    <>
      <ScreenTemplate
        title={t("nav.obligations")}
        figure={money(dashboard.summary.totalCommittedCents)}
        figureLabel={t("obligations.committedIn", {
          range: range(dashboard.window.startDate, dashboard.window.endDate),
        })}
        error={error}
      >
        <Tabs value={tab} onValueChange={(next) => setTab(String(next))} className="gap-4">
          <TabsList className="max-w-full">
            <TabsTrigger value="cycle">{t("obligations.cycleTitle")}</TabsTrigger>
            <TabsTrigger value="recurring">{t("obligations.recurringTab")}</TabsTrigger>
            <TabsTrigger value="history">{t("obligations.historyTitle")}</TabsTrigger>
          </TabsList>

          <TabsContent value="cycle" className="flex flex-col gap-8">
            {priorCount > 0 && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-medium">{t("obligations.priorTitle")}</h3>
                  <p className="font-medium tabular-nums">
                    {t("obligations.priorTotal", {
                      amount: money(dashboard.summary.priorCycleUnpaidCents),
                    })}
                  </p>
                </div>
                <p className="text-muted-foreground">{t("obligations.priorNote")}</p>
                <ObligationTable items={dashboard.pendingPreviousObligations} {...tableProps} />
              </div>
            )}
            {dashboard.obligations.length === 0 ? (
              <p className="text-muted-foreground">{t("obligations.empty")}</p>
            ) : (
              <ObligationTable items={byUrgency(dashboard.obligations)} {...tableProps} />
            )}
          </TabsContent>

          <TabsContent value="recurring">
            <TemplatesSection accounts={dashboard.accounts} onMutated={onMutated} />
          </TabsContent>

          <TabsContent value="history">
            <ObligationHistory
              reloadKey={historyVersion}
              currentPayCycleId={dashboard.payCycleId}
              {...tableProps}
            />
          </TabsContent>
        </Tabs>
      </ScreenTemplate>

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
    </>
  );
}
