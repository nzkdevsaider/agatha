import { Bell, Check, History, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { type ProposalView, type VirtualTentativeMovementView, api } from "../lib/api";
import { formatMoney } from "../lib/utils";

export function NotificationBell({
  badgeCount,
  today,
  onMutated,
}: {
  badgeCount: number;
  today: string;
  onMutated: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [virtualItems, setVirtualItems] = useState<VirtualTentativeMovementView[]>([]);
  const [proposals, setProposals] = useState<ProposalView[]>([]);
  const [historyItems, setHistoryItems] = useState<ProposalView[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadItems = useCallback(async () => {
    try {
      setError(null);
      if (showHistory) {
        const res = await api.getProposals({ limit: 20 });
        setHistoryItems(res.items.filter((p) => p.status !== "pending"));
      } else {
        const res = await api.getTentativeMovements(today);
        setVirtualItems(res.virtualObligations);
        setProposals(res.proposals);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("inbox.approveFailed"));
    }
  }, [showHistory, today, t]);

  useEffect(() => {
    if (open) {
      void loadItems();
    }
  }, [open, loadItems]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleOutside);
    }
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  async function handleAcceptVirtual(item: VirtualTentativeMovementView) {
    setBusyId(item.id);
    setError(null);
    try {
      await api.payObligation(item.obligationId, {
        actualCents: item.expectedCents,
        paidOn: today,
        accountId: item.accountId,
        counterpartyAccountId: item.counterpartyAccountId ?? undefined,
      });
      await onMutated();
      await loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("obligations.payFailed"));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectVirtual(item: VirtualTentativeMovementView) {
    setBusyId(item.id);
    setError(null);
    try {
      await api.dismissTentativeObligation(item.obligationId);
      await onMutated();
      await loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("inbox.rejectFailed"));
    } finally {
      setBusyId(null);
    }
  }

  async function handleApproveProposal(p: ProposalView) {
    setBusyId(p.id);
    setError(null);
    try {
      await api.approveProposal(p.id, p.preview?.currentLedgerRevision);
      await onMutated();
      await loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("inbox.approveFailed"));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectProposal(p: ProposalView) {
    setBusyId(p.id);
    setError(null);
    try {
      await api.rejectProposal(p.id);
      await onMutated();
      await loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("inbox.rejectFailed"));
    } finally {
      setBusyId(null);
    }
  }

  const totalPending = open && !showHistory ? virtualItems.length + proposals.length : badgeCount;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={t("bell.ariaLabel")}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] transition-colors hover:border-sky-400/50 hover:text-sky-300"
      >
        <Bell className="h-4 w-4" />
        {totalPending > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-slate-950 tabular-nums">
            {totalPending}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 w-96 max-w-[92vw] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 shadow-2xl">
          <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div>
              <h3 className="text-sm font-semibold">{t("bell.title", { count: totalPending })}</h3>
              <p className="text-[11px] text-[var(--text-muted)]">{t("bell.subtitle")}</p>
            </div>
            <button
              type="button"
              onClick={() => setShowHistory((prev) => !prev)}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <History className="h-3 w-3" />
              {showHistory ? t("bell.pendingToggle") : t("bell.historyToggle")}
            </button>
          </div>

          {error && (
            <p
              role="alert"
              className="mt-2 rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-xs text-rose-300"
            >
              {error}
            </p>
          )}

          <div className="mt-3 max-h-96 space-y-2.5 overflow-y-auto pr-1">
            {showHistory ? (
              historyItems.length === 0 ? (
                <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                  {t("bell.historyEmpty")}
                </p>
              ) : (
                historyItems.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{p.summary}</span>
                      <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] uppercase text-[var(--text-muted)]">
                        {p.status === "approved"
                          ? t("proposalStatus.approved")
                          : t("proposalStatus.rejected")}
                      </span>
                    </div>
                  </div>
                ))
              )
            ) : virtualItems.length === 0 && proposals.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">{t("bell.empty")}</p>
            ) : (
              <>
                {virtualItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-amber-500/30 bg-[var(--bg-elevated)] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                        {t("bell.sourceSystem")}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        {item.dueDate}
                      </span>
                    </div>
                    <p className="mt-1.5 font-semibold text-[var(--text-primary)]">
                      {item.summary}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)] tabular-nums">
                      {t("bell.balanceImpact", {
                        before: formatMoney(item.preview.beforeBalanceCents),
                        after: formatMoney(item.preview.afterBalanceCents),
                      })}
                    </p>
                    <div className="mt-2.5 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleRejectVirtual(item)}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] hover:border-rose-400/50 hover:text-rose-300 disabled:opacity-50"
                      >
                        <X className="h-3 w-3" />
                        {t("bell.reject")}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleAcceptVirtual(item)}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        <Check className="h-3 w-3" />
                        {t("bell.accept")}
                      </button>
                    </div>
                  </div>
                ))}

                {proposals.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-lg border border-sky-500/30 bg-[var(--bg-elevated)] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                        {p.source === "ai"
                          ? t("proposalSource.ai")
                          : t("proposalSource.mobile_capture")}
                      </span>
                      {p.preview?.isStale && (
                        <span className="text-[10px] text-amber-300">
                          {t("inbox.staleLabel", {
                            from: p.preview.baseLedgerRevision,
                            to: p.preview.currentLedgerRevision,
                          })}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 font-semibold text-[var(--text-primary)]">{p.summary}</p>
                    {p.preview && (
                      <div className="mt-1 space-y-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                        {Object.entries(p.preview.deltaBalances)
                          .filter(([, delta]) => delta !== 0)
                          .map(([accId]) => (
                            <p key={accId}>
                              {accId}:{" "}
                              {t("bell.balanceImpact", {
                                before: formatMoney(p.preview?.beforeBalances[accId] ?? 0),
                                after: formatMoney(p.preview?.afterBalances[accId] ?? 0),
                              })}
                            </p>
                          ))}
                      </div>
                    )}
                    <div className="mt-2.5 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => void handleRejectProposal(p)}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] hover:border-rose-400/50 hover:text-rose-300 disabled:opacity-50"
                      >
                        <X className="h-3 w-3" />
                        {t("bell.reject")}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => void handleApproveProposal(p)}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        <Check className="h-3 w-3" />
                        {t("bell.accept")}
                      </button>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
