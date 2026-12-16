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
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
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
import { type AccountView, api } from "@/lib/api";
import { dollarsToCents } from "@/lib/utils";
import { type FormEvent, useId, useState } from "react";

export type AccountDialogTarget = "create" | AccountView;

type BankAccountType = "Checking" | "Savings";

const BANK_ACCOUNT_TYPES: BankAccountType[] = ["Checking", "Savings"];
const LAST4_PATTERN = /^\d{4}$/;

interface AccountDialogProps {
  target: AccountDialogTarget | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function AccountDialog({ target, onClose, onSaved }: AccountDialogProps) {
  const { t } = useI18n();
  const editing = target !== null && target !== "create" ? target : null;
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t("common.close")} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {editing ? t("accounts.editTitle", { name: editing.name }) : t("accounts.createTitle")}
          </DialogTitle>
        </DialogHeader>
        {target !== null && (
          <AccountForm key={editing?.id ?? "create"} account={editing} onSaved={onSaved} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AccountForm({
  account,
  onSaved,
}: {
  account: AccountView | null;
  onSaved: () => Promise<void>;
}) {
  const { t } = useI18n();
  const id = useId();
  const [name, setName] = useState(account?.name ?? "");
  const [type, setType] = useState<BankAccountType>(
    account?.type === "Savings" ? "Savings" : "Checking",
  );
  const [bank, setBank] = useState(account?.bank ?? "");
  const [last4, setLast4] = useState(account?.last4 ?? "");
  const [openingBalance, setOpeningBalance] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last4Invalid = last4 !== "" && !LAST4_PATTERN.test(last4);

  const typeItems = BANK_ACCOUNT_TYPES.map((value) => ({
    value,
    label: t(`accounts.type.${value}`),
  }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (last4 !== "" && !LAST4_PATTERN.test(last4)) {
      setError(t("accounts.invalidLast4"));
      return;
    }
    const details = {
      name: name.trim(),
      bank: bank.trim() === "" ? null : bank.trim(),
      last4: last4 === "" ? null : last4,
    };
    setPending(true);
    setError(null);
    try {
      if (account) {
        await api.updateAccount(account.id, details);
      } else {
        await api.createAccount({
          ...details,
          type,
          openingBalanceCents: dollarsToCents(openingBalance) ?? 0,
        });
      }
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("accounts.saveFailed"));
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-6">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>{t("accounts.field.name")}</FieldLabel>
          <Input
            id={`${id}-name`}
            required
            maxLength={80}
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        {!account && (
          <Field>
            <FieldLabel htmlFor={`${id}-type`}>{t("accounts.field.type")}</FieldLabel>
            <Select
              items={typeItems}
              value={type}
              onValueChange={(value) => value && setType(value as BankAccountType)}
            >
              <SelectTrigger id={`${id}-type`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {typeItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Field className="col-span-2 sm:col-span-1">
            <FieldLabel htmlFor={`${id}-bank`}>{t("accounts.field.bank")}</FieldLabel>
            <Input
              id={`${id}-bank`}
              maxLength={80}
              autoComplete="off"
              value={bank}
              onChange={(event) => setBank(event.target.value)}
            />
          </Field>
          <Field className="col-span-2 sm:col-span-1" data-invalid={last4Invalid || undefined}>
            <FieldLabel htmlFor={`${id}-last4`}>{t("accounts.field.last4")}</FieldLabel>
            <Input
              id={`${id}-last4`}
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              pattern="\d{4}"
              className="tabular-nums"
              aria-invalid={last4Invalid || undefined}
              value={last4}
              onChange={(event) => setLast4(event.target.value.replace(/\D/g, ""))}
            />
          </Field>
        </div>
        {!account && (
          <Field>
            <FieldLabel htmlFor={`${id}-opening`}>{t("accounts.field.openingBalance")}</FieldLabel>
            <Input
              id={`${id}-opening`}
              type="number"
              inputMode="decimal"
              step="0.01"
              className="tabular-nums"
              value={openingBalance}
              onChange={(event) => setOpeningBalance(event.target.value)}
            />
          </Field>
        )}
      </FieldGroup>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <DialogClose render={<Button variant="outline" disabled={pending} />}>
          {t("accounts.cancel")}
        </DialogClose>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" />}
          {pending ? t("accounts.saving") : account ? t("accounts.save") : t("accounts.create")}
        </Button>
      </DialogFooter>
    </form>
  );
}
