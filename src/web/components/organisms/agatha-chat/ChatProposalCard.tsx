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
import { Skeleton } from "@/components/ui/skeleton";
import { useState } from "react";
import { useI18n } from "../../../i18n";
import { MovementCard } from "../../molecules/notifications/MovementCard";
import {
  describeBalances,
  describeBatch,
  describeMovement,
  movementOfPayload,
} from "../../molecules/notifications/movements";
import { ProposalDiff } from "./ProposalDiff";
import type { ChatProposal, Decision, ProposalDetails } from "./useChatSession";

export type Decide = (proposalId: string, decision: Decision) => void;

export function ChatProposalCard({
  proposal,
  details,
  onReloadDetails,
  onDecide,
  busyKind,
}: {
  proposal: ChatProposal;
  details: ProposalDetails;
  onReloadDetails: () => void;
  onDecide?: Decide;
  busyKind: Decision | null;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const [confirmingReject, setConfirmingReject] = useState(false);

  if (proposal.status !== "pending" || !onDecide) {
    return (
      <div className="flex flex-col gap-1 rounded-lg border px-3 py-2 text-sm">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 [overflow-wrap:anywhere]">{proposal.summary}</p>
          <Badge variant={proposal.status === "approved" ? "default" : "secondary"}>
            {t(`ai.proposalStatus.${proposal.status}`)}
          </Badge>
        </div>
        {proposal.status === "pending" && (
          <p className="text-xs text-muted-foreground">{t("ai.proposalInNotifications")}</p>
        )}
      </div>
    );
  }

  const view = details.byId[proposal.id];
  const payload = view?.payload;
  const accountName = (id: string) => details.accountNames[id] ?? t("bell.unknownAccount");
  const changesLabels =
    payload?.action === "update_categories" || payload?.action === "update_accounts";
  const rows =
    !payload || changesLabels
      ? []
      : payload.action === "create_transactions"
        ? describeBatch(payload.data.transactions, i18n, accountName)
        : describeMovement(movementOfPayload(payload), i18n, accountName);

  return (
    <div className="p-px">
      <MovementCard
        summary={proposal.summary}
        accessibleName={proposal.summary}
        staleLabel={
          view?.preview?.isStale
            ? t("inbox.staleLabel", {
                from: view.preview.baseLedgerRevision,
                to: view.preview.currentLedgerRevision,
              })
            : undefined
        }
        rows={rows}
        balanceLines={describeBalances(view?.preview ?? null, i18n, accountName)}
        busyKind={busyKind}
        disabled={busyKind !== null}
        approveDisabled={!payload}
        onReject={() => setConfirmingReject(true)}
        onApprove={() => onDecide(proposal.id, "approve")}
      >
        {changesLabels && <ProposalDiff proposalId={proposal.id} />}
        {!payload && details.status === "loading" && (
          <output>
            <span className="sr-only">{t("ai.detailsLoading")}</span>
            <Skeleton className="h-16 w-full" />
          </output>
        )}
        {!payload && details.status !== "loading" && (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-col items-start gap-2">
              {t("ai.detailsFailed")}
              <Button type="button" variant="outline" size="sm" onClick={onReloadDetails}>
                {t("ai.retry")}
              </Button>
            </AlertDescription>
          </Alert>
        )}
      </MovementCard>
      <AlertDialog open={confirmingReject} onOpenChange={setConfirmingReject}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("bell.rejectTitle")}</AlertDialogTitle>
            <AlertDialogDescription className="[overflow-wrap:anywhere]">
              {t("bell.rejectBody", { summary: proposal.summary })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("records.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmingReject(false);
                onDecide(proposal.id, "reject");
              }}
            >
              {t("bell.reject")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
