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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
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
import { fv, useZodForm } from "@/lib/zod-form";
import { useState } from "react";
import { z } from "zod";
import { useAccountCreation } from "../accounts/useAccountCreation";
import type { AttachedReceipt } from "./ObligationTable";

const payAmountSchema = fv.money({ allowZero: false });

const paySchema = z.object({
  amount: payAmountSchema,
  paidOn: fv.date(),
  accountId: fv.choice(),
});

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
  const [amount, setAmount] = useState((obligation.expectedCents / 100).toFixed(2));
  const [paidOn, setPaidOn] = useState(today);
  const [accountId, setAccountId] = useState<string | null>(obligation.accountId);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const accountCreation = useAccountCreation();
  const accountItems = accounts.map((account) => ({ value: account.id, label: account.name }));

  const form = useZodForm(paySchema, { amount, paidOn, accountId: accountId ?? "" });
  const parsedAmount = payAmountSchema.safeParse(amount);
  const validCents = parsedAmount.success ? parsedAmount.data : null;

  async function submit(values: z.output<typeof paySchema>) {
    setPending(true);
    setError(null);
    try {
      await api.payObligation(obligation.id, {
        actualCents: values.amount,
        paidOn: values.paidOn,
        accountId: values.accountId,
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
    <form
      ref={form.formRef}
      noValidate
      onSubmit={form.handleSubmit(submit)}
      className="flex flex-col gap-6"
    >
      <FieldGroup>
        <div className="grid grid-cols-2 gap-4">
          <Field data-invalid={form.invalid("amount")}>
            <FieldLabel htmlFor={form.field("amount").id}>{t("obligations.payAmount")}</FieldLabel>
            <Input
              {...form.field("amount")}
              type="text"
              inputMode="decimal"
              required
              autoFocus
              className="tabular-nums"
              placeholder={t("obligations.placeholder.amount")}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <FieldError id={form.errorId("amount")}>{form.error("amount")}</FieldError>
          </Field>
          <Field data-invalid={form.invalid("paidOn")}>
            <FieldLabel htmlFor={form.field("paidOn").id}>{t("obligations.paidOn")}</FieldLabel>
            <Input
              {...form.field("paidOn")}
              type="date"
              required
              className="tabular-nums"
              value={paidOn}
              onChange={(event) => setPaidOn(event.target.value)}
            />
            <FieldError id={form.errorId("paidOn")}>{form.error("paidOn")}</FieldError>
          </Field>
        </div>
        <Field data-invalid={form.invalid("accountId")}>
          <FieldLabel htmlFor={form.field("accountId").id}>{t("obligations.paidFrom")}</FieldLabel>
          <Select
            items={accountItems}
            value={accountId}
            onValueChange={accountCreation.onValueChange((next) => {
              form.edit("accountId");
              setAccountId(next);
            })}
          >
            <SelectTrigger {...form.field("accountId")} className="w-full">
              <SelectValue placeholder={t("obligations.placeholder.account")} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {accountItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
              {accountCreation.option}
            </SelectContent>
          </Select>
          {accountCreation.dialog}
          <FieldError id={form.errorId("accountId")}>{form.error("accountId")}</FieldError>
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
