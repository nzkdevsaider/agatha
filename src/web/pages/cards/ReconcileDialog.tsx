import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n";
import { type CardView, type CreditCardStatusView, api } from "@/lib/api";
import { dollarsToCents } from "@/lib/utils";
import { type FormEvent, useId, useState } from "react";

interface ReconcileDialogProps {
  card: CardView | null;
  status: CreditCardStatusView | undefined;
  onClose: () => void;
  onReconciled: () => Promise<void>;
}

export function ReconcileDialog({ card, status, onClose, onReconciled }: ReconcileDialogProps) {
  const { t, date } = useI18n();
  return (
    <Dialog open={card !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t("common.close")}>
        {card && status && (
          <>
            <DialogHeader>
              <DialogTitle>{t("cards.reconcileTitle", { name: card.label })}</DialogTitle>
              <DialogDescription>
                {t("cards.reconcileBody", { date: date(status.cycle.currentStatementClose) })}
              </DialogDescription>
            </DialogHeader>
            <ReconcileForm key={card.id} card={card} status={status} onReconciled={onReconciled} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReconcileForm({
  card,
  status,
  onReconciled,
}: {
  card: CardView;
  status: CreditCardStatusView;
  onReconciled: () => Promise<void>;
}) {
  const { t, money } = useI18n();
  const id = useId();
  const [statementDebt, setStatementDebt] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const actualCents = dollarsToCents(statementDebt);
    if (actualCents === null || actualCents < 0) {
      setError(t("cards.invalidStatementDebt"));
      return;
    }
    setPending(true);
    setError(null);
    try {
      await api.reconcileCreditCard({
        accountId: card.accountId,
        statementClosingDate: status.cycle.currentStatementClose,
        actualStatementDebtCents: actualCents,
        notes: t("cards.reconcileNote"),
      });
      await onReconciled();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("cards.saveFailed"));
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-6">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${id}-debt`}>{t("cards.statementDebt")}</FieldLabel>
          <Input
            id={`${id}-debt`}
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            required
            autoFocus
            className="tabular-nums"
            aria-describedby={`${id}-projected`}
            value={statementDebt}
            onChange={(event) => setStatementDebt(event.target.value)}
          />
          <FieldDescription id={`${id}-projected`} className="tabular-nums">
            {t("cards.projectedDebt", { amount: money(card.credit?.debtCents ?? 0) })}
          </FieldDescription>
        </Field>
      </FieldGroup>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <DialogClose render={<Button variant="outline" disabled={pending} />}>
          {t("cards.cancel")}
        </DialogClose>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" />}
          {t("cards.reconcileConfirm")}
        </Button>
      </DialogFooter>
    </form>
  );
}
