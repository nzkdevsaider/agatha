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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n";
import { type CardView, type CreditCardStatusView, api } from "@/lib/api";
import { fv, useZodForm } from "@/lib/zod-form";
import { useId, useState } from "react";
import { z } from "zod";

const reconcileSchema = z.object({ statementDebt: fv.money() });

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
  const form = useZodForm(reconcileSchema, { statementDebt });
  const debtField = form.field("statementDebt");

  async function submit(values: z.output<typeof reconcileSchema>) {
    setPending(true);
    setError(null);
    try {
      await api.reconcileCreditCard({
        accountId: card.accountId,
        statementClosingDate: status.cycle.currentStatementClose,
        actualStatementDebtCents: values.statementDebt,
        notes: t("cards.reconcileNote"),
      });
      await onReconciled();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("cards.saveFailed"));
      setPending(false);
    }
  }

  return (
    <form
      ref={form.formRef}
      noValidate
      onSubmit={form.handleSubmit(submit)}
      className="flex flex-col gap-6"
    >
      <FieldGroup>
        <Field data-invalid={form.invalid("statementDebt")}>
          <FieldLabel htmlFor={debtField.id}>{t("cards.statementDebt")}</FieldLabel>
          <Input
            {...debtField}
            inputMode="decimal"
            required
            autoFocus
            className="tabular-nums"
            placeholder={t("cards.statementDebtPlaceholder")}
            aria-describedby={[debtField["aria-describedby"], `${id}-projected`]
              .filter(Boolean)
              .join(" ")}
            value={statementDebt}
            onChange={(event) => setStatementDebt(event.target.value)}
          />
          <FieldDescription id={`${id}-projected`} className="tabular-nums">
            {t("cards.projectedDebt", { amount: money(card.credit?.debtCents ?? 0) })}
          </FieldDescription>
          <FieldError id={form.errorId("statementDebt")}>{form.error("statementDebt")}</FieldError>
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
