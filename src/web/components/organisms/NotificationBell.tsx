import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Bell, BellOff, History, Inbox } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useI18n } from "../../i18n";
import {
  ApiError,
  type AppNotificationView,
  type ProposalView,
  type VirtualTentativeMovementView,
  api,
} from "../../lib/api";
import { AlertNotification } from "../molecules/notifications/AlertNotification";
import { HistoryCard } from "../molecules/notifications/HistoryCard";
import { MovementCard } from "../molecules/notifications/MovementCard";
import {
  type FieldRow,
  type Movement,
  movementOfPayload,
  movementOfVirtual,
} from "../molecules/notifications/movements";

type PendingAction =
  | { kind: "reject-proposal"; proposal: ProposalView }
  | { kind: "reject-virtual"; item: VirtualTentativeMovementView }
  | { kind: "reapprove"; proposal: ProposalView; revision: number };

type Busy = { id: string; kind: "approve" | "reject" } | null;

const MOVEMENT_KINDS = new Set(["obligation.tentative", "proposal.pending"]);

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
  const [alerts, setAlerts] = useState<AppNotificationView[]>([]);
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
        const [movements, accounts, notifications] = await Promise.all([
          api.getTentativeMovements(today),
          api.getAccounts(),
          api.getNotifications(today),
        ]);
        setAlerts(notifications.items.filter((item) => !MOVEMENT_KINDS.has(item.kind)));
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

  async function dismissAlert(id: string) {
    setBusy({ id, kind: "reject" });
    setError(null);
    try {
      await api.dismissNotification(id);
      await onMutated();
      await loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("notifications.dismissFailed"));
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
      if (err instanceof ApiError && err.code === "SUPERSEDED") {
        await loadItems();
        setError(t("inbox.proposalSuperseded"));
        return;
      }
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

  const totalPending =
    open && !showHistory ? alerts.length + virtualItems.length + proposals.length : badgeCount;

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

  const hasNoItems =
    alerts.length + virtualItems.length + proposals.length + historyItems.length === 0;

  function handleOpenChange(next: boolean) {
    if (!next && pendingAction !== null) return;
    setOpen(next);
  }

  function renderBody() {
    if (loading && hasNoItems) {
      return (
        <output className="flex flex-col gap-3">
          <span className="sr-only">{t("bell.loading")}</span>
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </output>
      );
    }
    if (showHistory) {
      if (historyItems.length === 0) {
        return (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <History aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{t("bell.historyEmpty")}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        );
      }
      return (
        <ul className="flex flex-col gap-2">
          {historyItems.map((proposal) => (
            <li key={proposal.id}>
              <HistoryCard proposal={proposal} />
            </li>
          ))}
        </ul>
      );
    }
    if (alerts.length === 0 && virtualItems.length === 0 && proposals.length === 0) {
      return (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Inbox aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{t("bell.empty")}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      );
    }
    return (
      <ul className="flex flex-col gap-3">
        {alerts.map((notification) => (
          <li key={notification.id}>
            <AlertNotification
              notification={notification}
              disabled={busy?.id === notification.id}
              onDismiss={() => void dismissAlert(notification.id)}
            />
          </li>
        ))}
        {virtualItems.map((item) => (
          <li key={item.id}>
            <MovementCard
              summary={item.summary}
              accessibleName={item.name}
              rows={describeMovement(movementOfVirtual(item), t("bell.sourceSystem"))}
              balanceLines={[
                t("bell.balanceChange", {
                  name: accountName(item.preview.accountId),
                  before: money(item.preview.beforeBalanceCents),
                  after: money(item.preview.afterBalanceCents),
                }),
              ]}
              busyKind={busy?.id === item.id ? busy.kind : null}
              disabled={busy?.id === item.id}
              onReject={() => setPendingAction({ kind: "reject-virtual", item })}
              onApprove={() => void acceptVirtual(item)}
            />
          </li>
        ))}
        {proposals.map((p) => {
          const deltas = p.preview
            ? Object.keys(p.preview.deltaBalances).filter(
                (accId) => p.preview?.deltaBalances[accId] !== 0,
              )
            : [];
          return (
            <li key={p.id}>
              <MovementCard
                summary={p.summary}
                accessibleName={p.summary}
                staleLabel={
                  p.preview?.isStale
                    ? t("inbox.staleLabel", {
                        from: p.preview.baseLedgerRevision,
                        to: p.preview.currentLedgerRevision,
                      })
                    : undefined
                }
                rows={describeMovement(
                  movementOfPayload(p.payload),
                  p.source === "ai" ? t("proposalSource.ai") : t("proposalSource.mobile_capture"),
                )}
                balanceLines={deltas.map((accId) =>
                  t("bell.balanceChange", {
                    name: accountName(accId),
                    before: money(p.preview?.beforeBalances[accId] ?? 0),
                    after: money(p.preview?.afterBalances[accId] ?? 0),
                  }),
                )}
                busyKind={busy?.id === p.id ? busy.kind : null}
                disabled={busy?.id === p.id}
                onReject={() => setPendingAction({ kind: "reject-proposal", proposal: p })}
                onApprove={() => void approveProposal(p)}
              />
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger
          render={
            <Button
              variant="ghost"
              size="icon-lg"
              className="relative text-muted-foreground"
              aria-label={tc("bell.trigger", totalPending)}
            />
          }
        >
          <Bell aria-hidden="true" />
          {totalPending > 0 && (
            <Badge
              aria-hidden="true"
              className="absolute -top-1 -right-1 min-w-5 justify-center px-1 tabular-nums"
            >
              {totalPending}
            </Badge>
          )}
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[min(36rem,calc(100vw-1rem))] gap-3 p-3">
          <PopoverHeader className="flex-row items-center justify-between gap-2">
            <PopoverTitle>{t("bell.title")}</PopoverTitle>
            <Button variant="ghost" size="sm" onClick={() => setShowHistory((prev) => !prev)}>
              {showHistory ? (
                <BellOff data-icon="inline-start" aria-hidden="true" />
              ) : (
                <History data-icon="inline-start" aria-hidden="true" />
              )}
              {showHistory ? t("bell.pendingToggle") : t("bell.historyToggle")}
            </Button>
          </PopoverHeader>
          <Separator />
          <div className="flex max-h-[min(32rem,60vh)] flex-col gap-3 overflow-y-auto">
            {error && (
              <Alert variant="destructive">
                <AlertDescription className="[overflow-wrap:anywhere]">{error}</AlertDescription>
              </Alert>
            )}
            {renderBody()}
          </div>
        </PopoverContent>
      </Popover>

      <AlertDialog
        open={pendingAction !== null}
        onOpenChange={(next) => {
          if (!next) setPendingAction(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmCopy.title}</AlertDialogTitle>
            <AlertDialogDescription className="[overflow-wrap:anywhere]">
              {confirmCopy.body}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("records.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant={confirmCopy.destructive ? "destructive" : "default"}
              onClick={() => void confirmPendingAction()}
            >
              {confirmCopy.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
