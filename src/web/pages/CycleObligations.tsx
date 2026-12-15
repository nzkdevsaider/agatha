import { CheckCircle2, FileCheck, Upload } from "lucide-react";
import { useState } from "react";
import { SpotlightCard } from "../components/ui/spotlight-card";
import { type DashboardView, type ObligationView, api } from "../lib/api";
import { formatMoney } from "../lib/utils";

export function CycleObligations({
  dashboard,
  onMutated,
}: {
  dashboard: DashboardView;
  onMutated: () => Promise<void>;
}) {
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
      setError(err instanceof Error ? err.message : "Failed to pay obligation");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <SpotlightCard>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">Cycle Obligations — {dashboard.payCycleId}</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Mark bills paid with optional actual amount override and receipt proof (JPEG, PNG, WebP,
            PDF).
          </p>
        </div>
        <span className="text-xs text-[var(--text-muted)] tabular-nums">
          Total committed: {formatMoney(dashboard.summary.totalCommittedCents)}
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
              <th className="py-2">Obligation</th>
              <th className="py-2">Due</th>
              <th className="py-2">Type</th>
              <th className="py-2 text-right">Baseline</th>
              <th className="py-2 text-right">Actual ($)</th>
              <th className="py-2">Status</th>
              <th className="py-2 text-right">Action</th>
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
                  <td className="py-2.5 text-xs text-[var(--text-muted)]">{ob.type}</td>
                  <td className="py-2.5 text-right">{formatMoney(ob.expectedCents)}</td>
                  <td className="py-2.5 text-right">
                    {isPaid ? (
                      formatMoney(ob.actualCents ?? ob.expectedCents)
                    ) : (
                      <input
                        aria-label={`Actual amount for ${ob.name}`}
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
                      {ob.status}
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
                          View Receipt
                        </a>
                      ) : (
                        <span className="text-xs text-amber-300">No proof</span>
                      )
                    ) : (
                      <div className="inline-flex items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs hover:border-sky-400/50">
                          <Upload className="h-3.5 w-3.5" />
                          Pay + Proof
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
                          Mark Paid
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
