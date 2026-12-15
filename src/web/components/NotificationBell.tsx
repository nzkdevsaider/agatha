import { Dialog } from "@/components/legacy-dialog";
import { Bell, Check, History, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useI18n } from "../i18n";
import {
  ApiError,
  type ProposalPayload,
  type ProposalView,
  type VirtualTentativeMovementView,
  api,
} from "../lib/api";

interface Movement {
  date?: string;
  accountId?: string;
  counterpartyId?: string | null;
  category?: string;
  amountCents?: number;
  description?: string;
}

interface FieldRow {
  label: string;
  value: string;
  numeric?: boolean;
}

type PendingAction =
  | { kind: "reject-proposal"; proposal: ProposalView }
  | { kind: "reject-virtual"; item: VirtualTentativeMovementView }
  | { kind: "reapprove"; proposal: ProposalView; revision: number };

type Busy = { id: string; kind: "approve" | "reject" } | null;

const secondaryButtonClass =
  "inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-elevated disabled:opacity-50";
const primaryButtonClass =
  "inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50";

const autofocusOnMount = (element: HTMLElement | null) => element?.setAttribute("autofocus", "");

function movementOfPayload(payload: ProposalPayload | undefined): Movement {
  if (!payload) return {};
  switch (payload.action) {
    case "create_transaction":
      return {
        date: payload.data.occurredOn,
        accountId: payload.data.accountId,
        counterpartyId: payload.data.counterpartyAccountId,
        category: payload.data.category,
        amountCents: payload.data.amountCents,
        description: payload.data.description,
      };
    case "pay_obligation":
      return {
        date: payload.data.paidOn,
        accountId: payload.data.accountId,
        counterpartyId: payload.data.counterpartyAccountId,
        amountCents: payload.data.actualCents,
        description: payload.data.notes,
      };
    case "reconcile_credit_card":
      return {
        date: payload.data.statementClosingDate,
        accountId: payload.data.accountId,
        amountCents: payload.data.actualStatementDebtCents,
        description: payload.data.notes,
      };
  }
}

function movementOfVirtual(item: VirtualTentativeMovementView): Movement {
  return {
    date: item.dueDate,
    accountId: item.accountId,
    counterpartyId: item.counterpartyAccountId,
    category: item.category,
    amountCents: item.expectedCents,
    description: item.name,
  };
}

function FieldList({ rows }: { rows: FieldRow[] }) {
  return (
    <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
      {rows.flatMap((row) => [
        <dt key={`${row.label}-label`} className="text-muted-foreground">
          {row.label}
        </dt>,
        <dd
          key={`${row.label}-value`}
          className={`break-words ${row.numeric ? "tabular-nums" : ""}`}
        >
          {row.value}
        </dd>,
      ])}
    </dl>
  );
}

export function NotificationBell({
  badgeCount,
  today,
  onMutated,
}: {
  badgeCount: number;
  today: string;
  onMutated: () => Promise<void>;
}) {
  const { t, tc, money, date, timestamp } = useI18n();
  const [open, setOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [loading, setLoading] = useState(false);
  const [virtualItems, setVirtualItems] = useState<VirtualTentativeMovementView[]>([]);
  const [proposals, setProposals] = useState<ProposalView[]>([]);
  const [historyItems, setHistoryItems] = useState<ProposalView[]>([]);
  const [accountNames, setAccountNames] = useState<Map<string, string>>(new Map());
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

  const accountName = (id: string) => accountNames.get(id) ?? t("bell.unknownAccount");

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      setError(null);
      if (showHistory) {
        const res = await api.getProposals({ limit: 20 });
        setHistoryItems(res.items.filter((p) => p.status !== "pending"));
      } else {
        const [movements, accounts] = await Promise.all([
          api.getTentativeMovements(today),
          api.getAccounts(),
        ]);
        setVirtualItems(movements.virtualObligations);
        setProposals(movements.proposals);
        setAccountNames(new Map(accounts.items.map((a) => [a.id, a.name])));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("records.requestFailed"));
    } finally {
      setLoading(false);
    }
  }, [showHistory, today, t]);

  useEffect(() => {
    if (open) {
      void loadItems();
    }
  }, [open, loadItems]);

  async function perform(
    id: string,
    kind: "approve" | "reject",
    work: () => Promise<unknown>,
    fallback: string,
  ) {
    setBusy({ id, kind });
    setError(null);
    try {
      await work();
      await onMutated();
      await loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(null);
    }
  }

  function acceptVirtual(item: VirtualTentativeMovementView) {
    return perform(
      item.id,
      "approve",
      () =>
        api.payObligation(item.obligationId, {
          actualCents: item.expectedCents,
          paidOn: today,
          accountId: item.accountId,
          counterpartyAccountId: item.counterpartyAccountId ?? undefined,
        }),
      t("obligations.payFailed"),
    );
  }

  async function approveProposal(p: ProposalView, expectedRevision?: number) {
    const acceptedRevision = expectedRevision ?? p.baseLedgerRevision;
    setBusy({ id: p.id, kind: "approve" });
    setError(null);
    try {
      await api.approveProposal(p.id, expectedRevision);
      await onMutated();
      await loadItems();
    } catch (err) {
      const message = err instanceof Error ? err.message : t("inbox.approveFailed");
      if (!(err instanceof ApiError && err.code === "STALE_REVISION")) {
        setError(message);
        return;
      }
      const fresh = await api.getTentativeMovements(today).catch(() => null);
      const current = fresh?.proposals.find((candidate) => candidate.id === p.id);
      const currentRevision = current?.preview?.currentLedgerRevision;
      if (fresh) {
        setVirtualItems(fresh.virtualObligations);
        setProposals(fresh.proposals);
      }
      if (current && currentRevision !== undefined && currentRevision !== acceptedRevision) {
        setPendingAction({ kind: "reapprove", proposal: current, revision: currentRevision });
      } else {
        setError(message);
      }
    } finally {
      setBusy(null);
    }
  }

  async function confirmPendingAction() {
    if (!pendingAction) return;
    const action = pendingAction;
    setPendingAction(null);
    if (action.kind === "reject-proposal") {
      await perform(
        action.proposal.id,
        "reject",
        () => api.rejectProposal(action.proposal.id),
        t("inbox.rejectFailed"),
      );
    } else if (action.kind === "reject-virtual") {
      await perform(
        action.item.id,
        "reject",
        () => api.dismissTentativeObligation(action.item.obligationId),
        t("inbox.rejectFailed"),
      );
    } else {
      await approveProposal(action.proposal, action.revision);
    }
  }

  function describeMovement(movement: Movement, sourceLabel: string): FieldRow[] {
    const rows: FieldRow[] = [];
    if (movement.date) {
      rows.push({ label: t("bell.field.date"), value: date(movement.date), numeric: true });
    }
    if (movement.accountId) {
      rows.push({ label: t("bell.field.account"), value: accountName(movement.accountId) });
    }
    if (movement.counterpartyId) {
      rows.push({ label: t("bell.field.toAccount"), value: accountName(movement.counterpartyId) });
    }
    if (movement.category) {
      rows.push({ label: t("bell.field.category"), value: movement.category });
    }
    if (movement.amountCents !== undefined) {
      rows.push({
        label: t("bell.field.amount"),
        value: money(movement.amountCents),
        numeric: true,
      });
    }
    if (movement.description) {
      rows.push({ label: t("bell.field.description"), value: movement.description });
    }
    rows.push({ label: t("bell.field.source"), value: sourceLabel });
    return rows;
  }

  const totalPending = open && !showHistory ? virtualItems.length + proposals.length : badgeCount;

  const confirmCopy =
    pendingAction?.kind === "reapprove"
      ? {
          title: t("inbox.staleTitle"),
          body: t("inbox.staleBody", {
            from: pendingAction.proposal.baseLedgerRevision,
            to: pendingAction.revision,
          }),
          confirmLabel: t("inbox.staleConfirm"),
          destructive: false,
        }
      : {
          title: t("bell.rejectTitle"),
          body: t("bell.rejectBody", {
            summary:
              pendingAction?.kind === "reject-virtual"
                ? pendingAction.item.summary
                : (pendingAction?.proposal.summary ?? ""),
          }),
          confirmLabel: t("bell.reject"),
          destructive: true,
        };

  return (
    <>
      <button
        type="button"
        aria-label={tc("bell.trigger", totalPending)}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-elevated hover:text-fg"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {totalPending > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-warning px-1 text-xs font-medium text-canvas tabular-nums"
          >
            {totalPending}
          </span>
        )}
      </button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t("bell.title")}
        className="w-[min(40rem,calc(100vw-2rem))]"
        actions={
          <button
            type="button"
            onClick={() => setShowHistory((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-elevated hover:text-fg"
          >
            <History className="h-4 w-4 shrink-0" aria-hidden="true" />
            {showHistory ? t("bell.pendingToggle") : t("bell.historyToggle")}
          </button>
        }
      >
        <div className="space-y-3 p-5">
          {error && (
            <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}

          {loading && virtualItems.length + proposals.length + historyItems.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t("bell.loading")}</p>
          ) : showHistory ? (
            historyItems.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {t("bell.historyEmpty")}
              </p>
            ) : (
              <ul className="space-y-2">
                {historyItems.map((p) => (
                  <li key={p.id} className="rounded-lg border border-line bg-elevated p-3 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 break-words font-medium">{p.summary}</span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                          p.status === "approved"
                            ? "bg-positive/10 text-positive"
                            : "bg-surface text-muted-foreground"
                        }`}
                      >
                        {p.status === "approved"
                          ? t("proposalStatus.approved")
                          : t("proposalStatus.rejected")}
                      </span>
                    </div>
                    <p className="mt-1 text-muted-foreground tabular-nums">
                      {timestamp(p.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )
          ) : virtualItems.length === 0 && proposals.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t("bell.empty")}</p>
          ) : (
            <ul className="space-y-3">
              {virtualItems.map((item) => (
                <li key={item.id} className="rounded-lg border border-line bg-elevated p-4 text-sm">
                  <p className="break-words font-medium">{item.summary}</p>
                  <FieldList
                    rows={describeMovement(movementOfVirtual(item), t("bell.sourceSystem"))}
                  />
                  <ul className="mt-3 space-y-0.5 text-muted-foreground tabular-nums">
                    <li>
                      {t("bell.balanceChange", {
                        name: accountName(item.preview.accountId),
                        before: money(item.preview.beforeBalanceCents),
                        after: money(item.preview.afterBalanceCents),
                      })}
                    </li>
                  </ul>
                  <div className="mt-4 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={busy?.id === item.id}
                      onClick={() => setPendingAction({ kind: "reject-virtual", item })}
                      className={secondaryButtonClass}
                    >
                      <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {busy?.id === item.id && busy.kind === "reject"
                        ? t("bell.rejecting")
                        : t("bell.reject")}
                      <span className="sr-only"> {item.name}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy?.id === item.id}
                      onClick={() => void acceptVirtual(item)}
                      className={primaryButtonClass}
                    >
                      <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {busy?.id === item.id && busy.kind === "approve"
                        ? t("bell.approving")
                        : t("bell.accept")}
                      <span className="sr-only"> {item.name}</span>
                    </button>
                  </div>
                </li>
              ))}

              {proposals.map((p) => {
                const deltas = p.preview
                  ? Object.keys(p.preview.deltaBalances).filter(
                      (accId) => p.preview?.deltaBalances[accId] !== 0,
                    )
                  : [];
                return (
                  <li key={p.id} className="rounded-lg border border-line bg-elevated p-4 text-sm">
                    <p className="break-words font-medium">{p.summary}</p>
                    {p.preview?.isStale && (
                      <p className="mt-1 text-warning">
                        {t("inbox.staleLabel", {
                          from: p.preview.baseLedgerRevision,
                          to: p.preview.currentLedgerRevision,
                        })}
                      </p>
                    )}
                    <FieldList
                      rows={describeMovement(
                        movementOfPayload(p.payload),
                        p.source === "ai"
                          ? t("proposalSource.ai")
                          : t("proposalSource.mobile_capture"),
                      )}
                    />
                    {deltas.length > 0 && (
                      <ul className="mt-3 space-y-0.5 text-muted-foreground tabular-nums">
                        {deltas.map((accId) => (
                          <li key={accId}>
                            {t("bell.balanceChange", {
                              name: accountName(accId),
                              before: money(p.preview?.beforeBalances[accId] ?? 0),
                              after: money(p.preview?.afterBalances[accId] ?? 0),
                            })}
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="mt-4 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={busy?.id === p.id}
                        onClick={() => setPendingAction({ kind: "reject-proposal", proposal: p })}
                        className={secondaryButtonClass}
                      >
                        <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {busy?.id === p.id && busy.kind === "reject"
                          ? t("bell.rejecting")
                          : t("bell.reject")}
                        <span className="sr-only"> {p.summary}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy?.id === p.id}
                        onClick={() => void approveProposal(p)}
                        className={primaryButtonClass}
                      >
                        <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {busy?.id === p.id && busy.kind === "approve"
                          ? t("bell.approving")
                          : t("bell.accept")}
                        <span className="sr-only"> {p.summary}</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Dialog>

      <Dialog
        open={pendingAction !== null}
        onClose={() => setPendingAction(null)}
        title={confirmCopy.title}
      >
        <div className="space-y-4 p-5">
          <p className="break-words text-sm">{confirmCopy.body}</p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              ref={autofocusOnMount}
              onClick={() => setPendingAction(null)}
              className={secondaryButtonClass}
            >
              {t("records.cancel")}
            </button>
            <button
              type="button"
              onClick={() => void confirmPendingAction()}
              className={
                confirmCopy.destructive
                  ? "rounded-lg bg-danger px-3 py-2 text-sm font-medium text-primary-foreground"
                  : primaryButtonClass
              }
            >
              {confirmCopy.confirmLabel}
            </button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
