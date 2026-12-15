import { Check, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { SpotlightCard } from "../components/ui/spotlight-card";
import { type ProposalView, api } from "../lib/api";
import { formatMoney } from "../lib/utils";

export function ProposalInbox({ onMutated }: { onMutated: () => Promise<void> }) {
  const [items, setItems] = useState<ProposalView[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await api.getProposals();
    setItems(res.items);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleApprove(p: ProposalView) {
    setError(null);
    try {
      await api.approveProposal(p.id, p.preview?.currentLedgerRevision);
      await Promise.all([load(), onMutated()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval failed");
    }
  }

  async function handleReject(id: string) {
    setError(null);
    try {
      await api.rejectProposal(id);
      await Promise.all([load(), onMutated()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rejection failed");
    }
  }

  return (
    <SpotlightCard>
      <h2 className="text-base font-semibold">AI & Mobile Capture Approval Queue</h2>
      <p className="mt-1 text-xs text-[var(--text-muted)]">
        Every AI proposal and iPhone street capture requires explicit review of its deterministic
        before/after balance diff before committing.
      </p>

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
          {error}
        </p>
      )}

      {items.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--text-muted)]">No proposals staged.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {items.map((p) => (
            <li
              key={p.id}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                    <span className="rounded bg-sky-500/15 px-2 py-0.5 text-sky-300">
                      {p.source}
                    </span>
                    {p.modelId && <span>{p.modelId}</span>}
                    <span>Status: {p.status}</span>
                    {p.preview?.isStale && (
                      <span className="text-amber-300">
                        Stale (rev {p.baseLedgerRevision} {"->"} {p.preview.currentLedgerRevision})
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm font-semibold">{p.summary}</p>
                </div>

                {p.status === "pending" && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleApprove(p)}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReject(p.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </div>
                )}
              </div>

              {p.preview && Object.keys(p.preview.deltaBalances).length > 0 && (
                <div className="mt-3 flex flex-wrap gap-4 border-t border-[var(--border-subtle)] pt-2 text-xs tabular-nums">
                  {Object.entries(p.preview.deltaBalances).map(([accId, delta]) => (
                    <div key={accId}>
                      <span className="text-[var(--text-muted)]">{accId}: </span>
                      <span>{formatMoney(p.preview?.beforeBalances[accId] ?? 0)}</span>
                      <span className="mx-1">{"->"}</span>
                      <span className="font-semibold text-sky-300">
                        {formatMoney(p.preview?.afterBalances[accId] ?? 0)}
                      </span>
                      <span className="ml-1 text-[var(--text-muted)]">
                        ({delta >= 0 ? "+" : ""}
                        {formatMoney(delta)})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </SpotlightCard>
  );
}
