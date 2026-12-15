import { CheckCircle2, FileCheck, Upload } from "lucide-react";
import { useState } from "react";
import { SpotlightCard } from "../components/ui/spotlight-card";
import { useI18n } from "../i18n";
import type { TranslationKey } from "../i18n/en";
import { type DashboardView, type ObligationView, api } from "../lib/api";
import { formatMoney } from "../lib/utils";

const STATUS_KEY: Record<ObligationView["status"], TranslationKey> = {
  Upcoming: "status.Upcoming",
  Due: "status.Due",
  PaidUnverified: "status.PaidUnverified",
  PaidWithProof: "status.PaidWithProof",
  Reconciled: "status.Reconciled",
};

const TYPE_KEY: Record<ObligationView["type"], TranslationKey> = {
  RealExpense: "txType.RealExpense",
  Transfer: "txType.Transfer",
};

export function CycleObligations({
  dashboard,
  onMutated,
}: {
  dashboard: DashboardView;
  onMutated: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [amountOverrides, setAmountOverrides] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handlePay(ob: ObligationView, file?: File) {
    setBusyId(ob.id);
    setError(null);
    try {
      let receiptId: string | undefined;
      if (file) {
        const uploaded = await api.uploadReceipt(file);
        receiptId = uploaded.id;
      }
      const rawAmount = amountOverrides[ob.id];
      const actualCents = rawAmount ? Math.round(Number(rawAmount) * 100) : ob.expectedCents;

      await api.payObligation(ob.id, {
        actualCents,
        paidOn: dashboard.today,
        accountId: ob.accountId,
        counterpartyAccountId: ob.counterpartyAccountId ?? undefined,
        receiptId,
      });
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("obligations.payFailed"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <SpotlightCard>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">
            {t("obligations.title", { cycleId: dashboard.payCycleId })}
          </h2>
          <p className="text-xs text-[var(--text-muted)]">{t("obligations.subtitle")}</p>
        </div>
        <span className="text-xs text-[var(--text-muted)] tabular-nums">
          {t("obligations.totalCommitted", {
            amount: formatMoney(dashboard.summary.totalCommittedCents),
          })}
        </span>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
          {error}
        </p>
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
              <th className="py-2">{t("obligations.col.obligation")}</th>
              <th className="py-2">{t("obligations.col.due")}</th>
              <th className="py-2">{t("obligations.col.type")}</th>
              <th className="py-2 text-right">{t("obligations.col.baseline")}</th>
              <th className="py-2 text-right">{t("obligations.col.actual")}</th>
              <th className="py-2">{t("obligations.col.status")}</th>
              <th className="py-2 text-right">{t("obligations.col.action")}</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {dashboard.obligations.map((ob) => {
              const isPaid =
                ob.status === "PaidWithProof" ||
                ob.status === "PaidUnverified" ||
                ob.status === "Reconciled";
              const defaultDollars = (ob.expectedCents / 100).toFixed(2);
              return (
                <tr key={ob.id} className="border-b border-[var(--border-subtle)]/50">
                  <td className="py-2.5 font-medium">{ob.name}</td>
                  <td className="py-2.5 text-[var(--text-muted)]">{ob.dueDate}</td>
                  <td className="py-2.5 text-xs text-[var(--text-muted)]">
                    {t(TYPE_KEY[ob.type])}
                  </td>
                  <td className="py-2.5 text-right">{formatMoney(ob.expectedCents)}</td>
                  <td className="py-2.5 text-right">
                    {isPaid ? (
                      formatMoney(ob.actualCents ?? ob.expectedCents)
                    ) : (
                      <input
                        aria-label={t("obligations.actualAria", { name: ob.name })}
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={amountOverrides[ob.id] ?? defaultDollars}
                        onChange={(e) =>
                          setAmountOverrides((prev) => ({ ...prev, [ob.id]: e.target.value }))
                        }
                        className="w-24 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-right text-xs"
                      />
                    )}
                  </td>
                  <td className="py-2.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-elevated)] px-2.5 py-0.5 text-xs">
                      {ob.hasReceipt ? (
                        <FileCheck className="h-3.5 w-3.5 text-emerald-400" />
                      ) : isPaid ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-amber-400" />
                      ) : null}
                      {t(STATUS_KEY[ob.status])}
                    </span>
                  </td>
                  <td className="py-2.5 text-right">
                    {isPaid ? (
                      ob.receiptId ? (
                        <a
                          href={`/api/receipts/${ob.receiptId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-sky-400 underline"
                        >
                          {t("obligations.viewReceipt")}
                        </a>
                      ) : (
                        <span className="text-xs text-amber-300">{t("obligations.noProof")}</span>
                      )
                    ) : (
                      <div className="inline-flex items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs hover:border-sky-400/50">
                          <Upload className="h-3.5 w-3.5" />
                          {t("obligations.payProof")}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            className="hidden"
                            disabled={busyId === ob.id}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) void handlePay(ob, file);
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busyId === ob.id}
                          onClick={() => void handlePay(ob)}
                          className="rounded-md bg-sky-500 px-2.5 py-1 text-xs font-medium text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                        >
                          {t("obligations.markPaid")}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </SpotlightCard>
  );
}
