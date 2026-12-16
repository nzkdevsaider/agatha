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
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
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
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useI18n } from "@/i18n";
import { type AccountView, type CardView, type CreateCardInput, api } from "@/lib/api";
import { dollarsToCents } from "@/lib/utils";
import { type FormEvent, useId, useState } from "react";

export type CardDialogTarget = "create" | CardView;

const NETWORKS = ["visa", "mastercard", "amex", "discover"] as const;
const LAST4_PATTERN = /^\d{4}$/;

const optionalText = (value: string) => (value.trim() === "" ? null : value.trim());
const optionalNumber = (value: string) => (value.trim() === "" ? null : Number(value));

interface CardDialogProps {
  target: CardDialogTarget | null;
  accounts: AccountView[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function CardDialog({ target, accounts, onClose, onSaved }: CardDialogProps) {
  const { t } = useI18n();
  const editing = target !== null && target !== "create" ? target : null;
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t("common.close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>
            {editing ? t("cards.editTitle", { name: editing.label }) : t("cards.createTitle")}
          </DialogTitle>
        </DialogHeader>
        {target !== null && (
          <CardForm
            key={editing?.id ?? "create"}
            card={editing}
            accounts={accounts}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CardForm({
  card,
  accounts,
  onSaved,
}: {
  card: CardView | null;
  accounts: AccountView[];
  onSaved: () => Promise<void>;
}) {
  const { t } = useI18n();
  const id = useId();
  const debitAccounts = accounts.filter((account) => account.type !== "CreditCard");
  const [kind, setKind] = useState<"credit" | "debit">(card?.kind ?? "credit");
  const [description, setDescription] = useState(card?.description ?? "");
  const [bank, setBank] = useState(card?.bank ?? "");
  const [network, setNetwork] = useState<string | null>(card?.network?.toLowerCase() ?? null);
  const [last4, setLast4] = useState(card?.last4 ?? "");
  const [holderName, setHolderName] = useState(card?.holderName ?? "");
  const [expiryMonth, setExpiryMonth] = useState(card?.expiryMonth?.toString() ?? "");
  const [expiryYear, setExpiryYear] = useState(card?.expiryYear?.toString() ?? "");
  const [closingDay, setClosingDay] = useState(card?.credit?.closingDay?.toString() ?? "");
  const [dueDay, setDueDay] = useState(card?.credit?.dueDay?.toString() ?? "");
  const [interestPct, setInterestPct] = useState(
    card?.credit?.monthlyInterestBps != null ? String(card.credit.monthlyInterestBps / 100) : "",
  );
  const [openingDebt, setOpeningDebt] = useState("");
  const [creditLimit, setCreditLimit] = useState(
    card?.credit?.limitCents != null ? String(card.credit.limitCents / 100) : "",
  );
  const [accountId, setAccountId] = useState<string | null>(
    card?.kind === "debit" ? card.accountId : (debitAccounts[0]?.id ?? null),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last4Invalid = last4 !== "" && !LAST4_PATTERN.test(last4);

  const networkItems = [
    ...NETWORKS.map((value) => ({ value, label: value === "amex" ? "Amex" : capitalize(value) })),
    { value: "other", label: t("cards.network.other") },
  ];
  const accountItems = debitAccounts.map((account) => ({ value: account.id, label: account.name }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!LAST4_PATTERN.test(last4)) {
      setError(t("cards.invalidLast4"));
      return;
    }
    const details = {
      description: description.trim(),
      bank: bank.trim(),
      network,
      last4,
      holderName: optionalText(holderName),
      expiryMonth: optionalNumber(expiryMonth),
      expiryYear: optionalNumber(expiryYear),
    };
    const creditCycle = {
      closingDay: optionalNumber(closingDay),
      dueDay: optionalNumber(dueDay),
      monthlyInterestBps: interestPct.trim() === "" ? null : Math.round(Number(interestPct) * 100),
      creditLimitCents: dollarsToCents(creditLimit),
    };
    setPending(true);
    setError(null);
    try {
      if (card) {
        await api.updateCard(
          card.id,
          card.kind === "credit" ? { ...details, ...creditCycle } : details,
        );
      } else {
        const body: CreateCardInput =
          kind === "credit"
            ? {
                kind,
                ...details,
                ...creditCycle,
                openingDebtCents: dollarsToCents(openingDebt) ?? 0,
              }
            : { kind, ...details, accountId: accountId ?? "" };
        await api.createCard(body);
      }
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("cards.saveFailed"));
      setPending(false);
    }
  }

  const showCredit = card ? card.kind === "credit" : kind === "credit";

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-6">
      <FieldGroup>
        {!card && (
          <Field>
            <FieldLabel id={`${id}-kind`}>{t("cards.field.kind")}</FieldLabel>
            <ToggleGroup
              aria-labelledby={`${id}-kind`}
              variant="outline"
              value={[kind]}
              onValueChange={(values) => {
                const next = values.find((value) => value !== kind);
                if (next === "credit" || next === "debit") setKind(next);
              }}
            >
              <ToggleGroupItem value="credit">{t("cards.kind.credit")}</ToggleGroupItem>
              <ToggleGroupItem value="debit">{t("cards.kind.debit")}</ToggleGroupItem>
            </ToggleGroup>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Field className="col-span-2 sm:col-span-1">
            <FieldLabel htmlFor={`${id}-bank`}>{t("cards.field.bank")}</FieldLabel>
            <Input
              id={`${id}-bank`}
              required
              maxLength={80}
              autoComplete="off"
              value={bank}
              onChange={(event) => setBank(event.target.value)}
            />
          </Field>
          <Field className="col-span-2 sm:col-span-1">
            <FieldLabel htmlFor={`${id}-network`}>{t("cards.field.network")}</FieldLabel>
            <Select items={networkItems} value={network} onValueChange={setNetwork}>
              <SelectTrigger id={`${id}-network`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {networkItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field className="col-span-2 sm:col-span-1" data-invalid={last4Invalid || undefined}>
            <FieldLabel htmlFor={`${id}-last4`}>{t("cards.field.last4")}</FieldLabel>
            <Input
              id={`${id}-last4`}
              required
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              pattern="\d{4}"
              className="tabular-nums"
              aria-invalid={last4Invalid || undefined}
              aria-describedby={`${id}-last4-hint`}
              value={last4}
              onChange={(event) => setLast4(event.target.value.replace(/\D/g, ""))}
            />
            <FieldDescription id={`${id}-last4-hint`}>
              {t("cards.field.last4Hint")}
            </FieldDescription>
          </Field>
          <Field className="col-span-2">
            <FieldLabel htmlFor={`${id}-description`}>{t("cards.field.description")}</FieldLabel>
            <Textarea
              id={`${id}-description`}
              maxLength={120}
              rows={2}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
          <Field className="col-span-2">
            <FieldLabel htmlFor={`${id}-holder`}>{t("cards.field.holder")}</FieldLabel>
            <Input
              id={`${id}-holder`}
              maxLength={80}
              autoComplete="off"
              value={holderName}
              onChange={(event) => setHolderName(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-month`}>{t("cards.field.expiryMonth")}</FieldLabel>
            <Input
              id={`${id}-month`}
              type="number"
              inputMode="numeric"
              min={1}
              max={12}
              className="tabular-nums"
              value={expiryMonth}
              onChange={(event) => setExpiryMonth(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-year`}>{t("cards.field.expiryYear")}</FieldLabel>
            <Input
              id={`${id}-year`}
              type="number"
              inputMode="numeric"
              min={2000}
              max={2100}
              className="tabular-nums"
              value={expiryYear}
              onChange={(event) => setExpiryYear(event.target.value)}
            />
          </Field>
        </div>

        {showCredit ? (
          <div className="grid grid-cols-2 gap-4">
            <DayField
              id={`${id}-closing`}
              label={t("cards.field.closingDay")}
              value={closingDay}
              onChange={setClosingDay}
            />
            <DayField
              id={`${id}-due`}
              label={t("cards.field.dueDay")}
              value={dueDay}
              onChange={setDueDay}
            />
            <Field>
              <FieldLabel htmlFor={`${id}-interest`}>{t("cards.field.interest")}</FieldLabel>
              <Input
                id={`${id}-interest`}
                type="number"
                inputMode="decimal"
                min={0}
                max={50}
                step="0.01"
                className="tabular-nums"
                value={interestPct}
                onChange={(event) => setInterestPct(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-limit`}>{t("cards.field.creditLimit")}</FieldLabel>
              <Input
                id={`${id}-limit`}
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                className="tabular-nums"
                value={creditLimit}
                onChange={(event) => setCreditLimit(event.target.value)}
              />
            </Field>
            {!card && (
              <Field>
                <FieldLabel htmlFor={`${id}-debt`}>{t("cards.field.openingDebt")}</FieldLabel>
                <Input
                  id={`${id}-debt`}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  className="tabular-nums"
                  value={openingDebt}
                  onChange={(event) => setOpeningDebt(event.target.value)}
                />
              </Field>
            )}
          </div>
        ) : (
          !card && (
            <Field>
              <FieldLabel htmlFor={`${id}-account`}>{t("cards.field.account")}</FieldLabel>
              {accountItems.length > 0 ? (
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
              ) : (
                <FieldDescription>{t("cards.noDebitAccount")}</FieldDescription>
              )}
            </Field>
          )
        )}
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
        <Button type="submit" disabled={pending || (!card && kind === "debit" && !accountId)}>
          {pending && <Spinner data-icon="inline-start" />}
          {pending ? t("cards.saving") : card ? t("cards.save") : t("cards.create")}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DayField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={1}
        max={31}
        className="tabular-nums"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
