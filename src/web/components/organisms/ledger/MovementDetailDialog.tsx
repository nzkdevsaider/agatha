import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n";
import { type AccountView, ApiError, type TransactionDetailView, api } from "@/lib/api";
import { useRefreshCount } from "@/lib/catalog-events";
import { cn } from "@/lib/utils";
import { type ReactNode, useEffect, useState } from "react";

interface MovementDetailDialogProps {
  transactionId: string | null;
  accounts: AccountView[];
  onClose: () => void;
}

export function MovementDetailDialog({
  transactionId,
  accounts,
  onClose,
}: MovementDetailDialogProps) {
  const { t } = useI18n();
  return (
    <Dialog open={transactionId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t("common.close")} className="sm:max-w-md">
        {transactionId && (
          <MovementDetail key={transactionId} transactionId={transactionId} accounts={accounts} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function MovementDetail({
  transactionId,
  accounts,
}: {
  transactionId: string;
  accounts: AccountView[];
}) {
  const { t } = useI18n();
  const [detail, setDetail] = useState<TransactionDetailView | null>(null);
  const [failed, setFailed] = useState(false);

  const refreshCount = useRefreshCount();

  useEffect(() => {
    void refreshCount;
    let current = true;
    api
      .getTransaction(transactionId)
      .then((next) => {
        if (!current) return;
        setDetail(next);
        setFailed(false);
      })
      .catch((err) => {
        if (!current) return;
        if (err instanceof ApiError && err.status === 404) setDetail(null);
        setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [transactionId, refreshCount]);

  if (failed && !detail) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{t("movement.detailTitle")}</DialogTitle>
        </DialogHeader>
        <Alert variant="destructive">
          <AlertDescription>{t("movement.loadFailed")}</AlertDescription>
        </Alert>
      </>
    );
  }

  if (!detail) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{t("movement.detailTitle")}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-24 w-full" />
        </div>
      </>
    );
  }

  return <MovementDetailBody detail={detail} accounts={accounts} />;
}

function MovementDetailBody({
  detail,
  accounts,
}: {
  detail: TransactionDetailView;
  accounts: AccountView[];
}) {
  const { t, money, date, timestamp, secret } = useI18n();
  const originLabel = useOriginLabel();
  const { transaction, legs, origin } = detail;
  const accountName = (id: string) =>
    secret(accounts.find((account) => account.id === id)?.name ?? id);
  const outgoing = legs.find((leg) => leg.amountCents < 0);
  const incoming = legs.find((leg) => leg.amountCents > 0);
  const isTransfer = transaction.type === "Transfer" && outgoing && incoming;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("movement.detailTitle")}</DialogTitle>
        <DialogDescription>{secret(transaction.description)}</DialogDescription>
      </DialogHeader>
      <p
        className={cn(
          "font-semibold text-3xl tabular-nums tracking-tight",
          transaction.amountCents > 0 && !isTransfer && "text-positive",
        )}
      >
        {money(isTransfer ? Math.abs(transaction.amountCents) : transaction.amountCents)}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 text-sm">
        <DetailRow label={t("movement.type")}>{t(`txType.${transaction.type}`)}</DetailRow>
        <DetailRow label={t("movement.category")}>{transaction.category}</DetailRow>
        {isTransfer ? (
          <>
            <DetailRow label={t("movement.from")}>{accountName(outgoing.accountId)}</DetailRow>
            <DetailRow label={t("movement.to")}>{accountName(incoming.accountId)}</DetailRow>
          </>
        ) : (
          <DetailRow label={t("movement.account")}>{accountName(transaction.accountId)}</DetailRow>
        )}
        <DetailRow label={t("movement.occurredOn")}>
          {date(transaction.occurredOn, { day: "numeric", month: "long", year: "numeric" })}
        </DetailRow>
        <DetailRow label={t("movement.recordedAt")}>{timestamp(transaction.createdAt)}</DetailRow>
        <DetailRow label={t("movement.origin")}>{originLabel(origin.actor)}</DetailRow>
        {origin.proposal && (
          <DetailRow label={t("movement.proposal")}>{origin.proposal.summary}</DetailRow>
        )}
      </dl>
    </>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

function useOriginLabel() {
  const { t } = useI18n();
  return (actor: string | null) => {
    if (!actor) return t("movement.origin.unknown");
    const [kind, detail = ""] = actor.split(":");
    if (actor === "user:ofx_import") return t("movement.origin.import");
    if (kind === "user") return t("movement.origin.user");
    if (kind === "ai") return t("movement.origin.ai", { model: detail });
    if (kind === "mobile_capture") return t("movement.origin.capture");
    if (kind === "system") return t("movement.origin.system");
    return actor;
  };
}
