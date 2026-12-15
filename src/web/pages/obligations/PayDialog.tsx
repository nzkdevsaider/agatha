import { type FormEvent, useState } from "react";
import { Dialog } from "../../components/ui/dialog";
import { useI18n } from "../../i18n";
import { type AccountView, type ObligationView, api } from "../../lib/api";
import type { AttachedReceipt } from "./ObligationTable";
import {
  ErrorAlert,
  Field,
  autofocus,
  controlClass,
  dollarsToCents,
  primaryButtonClass,
  secondaryButtonClass,
} from "./form";

interface PayDialogProps {
  obligation: ObligationView | null;
  accounts: AccountView[];
  today: string;
  receipt: AttachedReceipt | undefined;
  onClose: () => void;
  onPaid: (obligation: ObligationView) => Promise<void>;
}

export function PayDialog({
  obligation,
  accounts,
  today,
  receipt,
  onClose,
  onPaid,
}: PayDialogProps) {
  const { t } = useI18n();
  const [pending, setPending] = useState(false);
  return (
    <Dialog
      open={obligation !== null}
      onClose={onClose}
      busy={pending}
      title={obligation ? t("obligations.payTitle", { name: obligation.name }) : ""}
    >
      {obligation && (
        <PayForm
          obligation={obligation}
          accounts={accounts}
          today={today}
          receipt={receipt}
          onClose={onClose}
          onPaid={onPaid}
          pending={pending}
          setPending={setPending}
        />
      )}
    </Dialog>
  );
}

function PayForm({
  obligation,
  accounts,
  today,
  receipt,
  onClose,
  onPaid,
  pending,
  setPending,
}: Omit<PayDialogProps, "obligation"> & {
  obligation: ObligationView;
  pending: boolean;
  setPending: (pending: boolean) => void;
}) {
  const { t, money } = useI18n();
  const [amount, setAmount] = useState((obligation.expectedCents / 100).toFixed(2));
  const [paidOn, setPaidOn] = useState(today);
  const [accountId, setAccountId] = useState(obligation.accountId);
  const [error, setError] = useState<string | null>(null);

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
        accountId,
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
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4 p-5">
      <Field label={t("obligations.payAmount")}>
        {(id) => (
          <input
            id={id}
            type="number"
            step="0.01"
            min="0.01"
            inputMode="decimal"
            required
            {...autofocus}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            className={`${controlClass} tabular-nums`}
          />
        )}
      </Field>
      <Field label={t("obligations.paidOn")}>
        {(id) => (
          <input
            id={id}
            type="date"
            required
            value={paidOn}
            onChange={(event) => setPaidOn(event.target.value)}
            className={`${controlClass} tabular-nums`}
          />
        )}
      </Field>
      <Field label={t("obligations.paidFrom")}>
        {(id) => (
          <select
            id={id}
            value={accountId}
            onChange={(event) => setAccountId(event.target.value)}
            className={controlClass}
          >
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="flex min-w-0 flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">{t("obligations.payReceipt")}</span>
        <span className="truncate" title={receipt?.name}>
          {receipt ? receipt.name : t("obligations.noReceiptAttached")}
        </span>
      </div>
      <ErrorAlert message={error} />
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <button type="button" onClick={onClose} disabled={pending} className={secondaryButtonClass}>
          {t("obligations.cancel")}
        </button>
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending
            ? t("obligations.paying")
            : t("obligations.payConfirm", {
                amount: money(validCents ?? obligation.expectedCents),
              })}
        </button>
      </div>
    </form>
  );
}
