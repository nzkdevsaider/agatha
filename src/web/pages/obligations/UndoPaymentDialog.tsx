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
import { useI18n } from "@/i18n";
import type { AccountView, ObligationView } from "@/lib/api";

interface UndoPaymentDialogProps {
  obligation: ObligationView | null;
  accounts: AccountView[];
  onClose: () => void;
  onConfirm: (obligation: ObligationView) => void;
}

export function UndoPaymentDialog({
  obligation,
  accounts,
  onClose,
  onConfirm,
}: UndoPaymentDialogProps) {
  const { t, money } = useI18n();
  const accountName = (id: string) => accounts.find((account) => account.id === id)?.name ?? id;
  const amount = obligation ? money(obligation.actualCents ?? obligation.expectedCents) : "";
  const reversalEffect = obligation
    ? obligation.type === "Transfer" && obligation.counterpartyAccountId
      ? t("obligations.undoEffectReversalTransfer", {
          amount,
          account: accountName(obligation.accountId),
          counterparty: accountName(obligation.counterpartyAccountId),
        })
      : t("obligations.undoEffectReversal", {
          amount,
          account: accountName(obligation.accountId),
        })
    : "";

  return (
    <AlertDialog open={obligation !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("obligations.undoTitle", { name: obligation?.name ?? "" })}
          </AlertDialogTitle>
          <AlertDialogDescription>{t("obligations.undoDescription")}</AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm tabular-nums">
          <li>{reversalEffect}</li>
          <li>{t("obligations.undoEffectBalance")}</li>
          <li>{t("obligations.undoEffectReceipt")}</li>
          <li>{t("obligations.undoEffectPending")}</li>
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("obligations.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              if (obligation) onConfirm(obligation);
            }}
          >
            {t("obligations.undoConfirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
