import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n";
import { type AccountView, type ObligationView, api } from "@/lib/api";
import { dollarsToCents } from "@/lib/utils";
import { type FormEvent, useId, useState } from "react";
import type { AttachedReceipt } from "./ObligationTable";

interface PayDialogProps {
  obligation: ObligationView | null;
  accounts: AccountView[];
  today: string;
  receipt: AttachedReceipt | undefined;
  onClose: () => void;
  onPaid: (obligation: ObligationView) => Promise<void>;
}

export function PayDialog({ obligation, onClose, ...formProps }: PayDialogProps) {
  const { t } = useI18n();
  return (
    <Dialog open={obligation !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t("common.close")}>
        {obligation && (
          <>
            <DialogHeader>
              <DialogTitle>{t("obligations.payTitle", { name: obligation.name })}</DialogTitle>
            </DialogHeader>
            <PayForm key={obligation.id} obligation={obligation} {...formProps} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PayForm({
  obligation,
  accounts,
  today,
  receipt,
  onPaid,
}: Omit<PayDialogProps, "obligation" | "onClose"> & { obligation: ObligationView }) {
  const { t, money } = useI18n();
  const id = useId();
  const [amount, setAmount] = useState((obligation.expectedCents / 100).toFixed(2));
  const [paidOn, setPaidOn] = useState(today);
  const [accountId, setAccountId] = useState<string | null>(obligation.accountId);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const accountItems = accounts.map((account) => ({ value: account.id, label: account.name }));

  const cents = dollarsToCents(amount);
  const validCents = cents !== null && cents > 0 ? cents : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (validCents === null) {
      setError(t("obligations.invalidPayAmount"));
      return;
    }
    setPending(true);
    setError(null);
    try {
      await api.payObligation(obligation.id, {
        actualCents: validCents,
        paidOn,
        accountId: accountId ?? obligation.accountId,
        counterpartyAccountId: obligation.counterpartyAccountId ?? undefined,
        receiptId: receipt?.id,
      });
      await onPaid(obligation);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("obligations.payFailed"));
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-6">
      <FieldGroup>
        <div className="grid grid-cols-2 gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-amount`}>{t("obligations.payAmount")}</FieldLabel>
            <Input
              id={`${id}-amount`}
              type="number"
              step="0.01"
              min="0.01"
              inputMode="decimal"
              required
              autoFocus
              className="tabular-nums"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-date`}>{t("obligations.paidOn")}</FieldLabel>
            <Input
              id={`${id}-date`}
              type="date"
              required
              className="tabular-nums"
              value={paidOn}
              onChange={(event) => setPaidOn(event.target.value)}
            />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor={`${id}-account`}>{t("obligations.paidFrom")}</FieldLabel>
          <Select items={accountItems} value={accountId} onValueChange={setAccountId}>
            <SelectTrigger id={`${id}-account`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {accountItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldTitle>{t("obligations.payReceipt")}</FieldTitle>
          <FieldDescription className="truncate" title={receipt?.name}>
            {receipt ? receipt.name : t("obligations.noReceiptAttached")}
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
          {t("obligations.cancel")}
        </DialogClose>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" />}
          {pending
            ? t("obligations.paying")
            : t("obligations.payConfirm", {
                amount: money(validCents ?? obligation.expectedCents),
              })}
        </Button>
      </DialogFooter>
    </form>
  );
}
