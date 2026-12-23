import { BankSelect } from "@/components/organisms/banks/BankSelect";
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
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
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
import { fv, useZodForm } from "@/lib/zod-form";
import { type ReactNode, useState } from "react";
import { z } from "zod";

export type AccountDialogTarget = "create" | AccountView;

type BankAccountType = "Checking" | "Savings";

const BANK_ACCOUNT_TYPES: BankAccountType[] = ["Checking", "Savings"];

const accountSchema = z.object({
  name: fv.text(80),
  type: z.enum(["Checking", "Savings"]),
  bank: fv.optionalText(80),
  accountNumber: z
    .string()
    .trim()
    .regex(/^([A-Za-z0-9][A-Za-z0-9 -]{0,33})?$/, "accounts.invalidNumber")
    .transform((value) => (value === "" ? null : value)),
  openingBalance: fv.optionalMoney({ allowNegative: true }),
});

interface AccountDialogProps {
  target: AccountDialogTarget | null;
  onClose: () => void;
  onSaved: (saved: AccountView) => Promise<void>;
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

export function AccountForm({
  account,
  onSaved,
  initialBank = "",
  secondary,
}: {
  account: AccountView | null;
  onSaved: (saved: AccountView) => Promise<void>;
  initialBank?: string;
  secondary?: ReactNode;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(account?.name ?? "");
  const [type, setType] = useState<BankAccountType>(
    account?.type === "Savings" ? "Savings" : "Checking",
  );
  const [bank, setBank] = useState(account?.bank ?? initialBank);
  const [accountNumber, setAccountNumber] = useState(account?.accountNumber ?? "");
  const [openingBalance, setOpeningBalance] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useZodForm(accountSchema, { name, type, bank, accountNumber, openingBalance });

  const typeItems = BANK_ACCOUNT_TYPES.map((value) => ({
    value,
    label: t(`accounts.type.${value}`),
  }));

  async function submit(values: z.output<typeof accountSchema>) {
    const details = {
      name: values.name,
      bank: values.bank === "" ? null : values.bank,
      accountNumber: values.accountNumber,
    };
    setPending(true);
    setError(null);
    try {
      const saved = account
        ? await api.updateAccount(account.id, details)
        : await api.createAccount({
            ...details,
            type: values.type,
            openingBalanceCents: values.openingBalance ?? 0,
          });
      await onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("accounts.saveFailed"));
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
        <Field data-invalid={form.invalid("name")}>
          <FieldLabel htmlFor={form.field("name").id}>{t("accounts.field.name")}</FieldLabel>
          <Input
            {...form.field("name")}
            required
            maxLength={80}
            autoComplete="off"
            placeholder={t("accounts.field.namePlaceholder")}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <FieldError id={form.errorId("name")}>{form.error("name")}</FieldError>
        </Field>
        {!account && (
          <Field data-invalid={form.invalid("type")}>
            <FieldLabel htmlFor={form.field("type").id}>{t("accounts.field.type")}</FieldLabel>
            <Select
              items={typeItems}
              value={type}
              onValueChange={(value) => {
                if (!value) return;
                form.edit("type");
                setType(value as BankAccountType);
              }}
            >
              <SelectTrigger {...form.field("type")} className="w-full">
                <SelectValue placeholder={t("accounts.field.typePlaceholder")} />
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
            <FieldError id={form.errorId("type")}>{form.error("type")}</FieldError>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Field className="col-span-2 sm:col-span-1" data-invalid={form.invalid("bank")}>
            <FieldLabel htmlFor={form.field("bank").id}>{t("accounts.field.bank")}</FieldLabel>
            <BankSelect
              {...form.field("bank")}
              value={bank}
              onChange={(next) => {
                form.edit("bank");
                setBank(next);
              }}
              optional
            />
            <FieldError id={form.errorId("bank")}>{form.error("bank")}</FieldError>
          </Field>
          <Field className="col-span-2 sm:col-span-1" data-invalid={form.invalid("accountNumber")}>
            <FieldLabel htmlFor={form.field("accountNumber").id}>
              {t("accounts.field.number")}
            </FieldLabel>
            <Input
              {...form.field("accountNumber")}
              type="text"
              autoCorrect="off"
              autoComplete="off"
              maxLength={34}
              className="tabular-nums"
              placeholder={t("accounts.field.numberPlaceholder")}
              value={accountNumber}
              onChange={(event) => setAccountNumber(event.target.value)}
            />
            <FieldError id={form.errorId("accountNumber")}>
              {form.error("accountNumber")}
            </FieldError>
          </Field>
        </div>
        {!account && (
          <Field data-invalid={form.invalid("openingBalance")}>
            <FieldLabel htmlFor={form.field("openingBalance").id}>
              {t("accounts.field.openingBalance")}
            </FieldLabel>
            <Input
              {...form.field("openingBalance")}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className="tabular-nums"
              placeholder={t("accounts.field.openingBalancePlaceholder")}
              value={openingBalance}
              onChange={(event) => setOpeningBalance(event.target.value)}
            />
            <FieldError id={form.errorId("openingBalance")}>
              {form.error("openingBalance")}
            </FieldError>
          </Field>
        )}
      </FieldGroup>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        {secondary ?? (
          <DialogClose render={<Button variant="outline" disabled={pending} />}>
            {t("accounts.cancel")}
          </DialogClose>
        )}
        <Button type="submit" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" />}
          {pending ? t("accounts.saving") : account ? t("accounts.save") : t("accounts.create")}
        </Button>
      </DialogFooter>
    </form>
  );
}
