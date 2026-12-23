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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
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
import { type ZodForm, fv, useZodForm } from "@/lib/zod-form";
import { useId, useState } from "react";
import { z } from "zod";
import { useAccountCreation } from "../accounts/useAccountCreation";

export type CardDialogTarget = "create" | CardView;

const NETWORKS = ["visa", "mastercard", "amex", "discover"] as const;
const LAST4_PATTERN = /^\d{4}$/;
const PERCENT_PATTERN = /^(\d+(\.\d{1,2})?)?$/;

const nullableText = (max: number) =>
  fv.optionalText(max).transform((value) => (value === "" ? null : value));

const interestBps = z
  .string()
  .trim()
  .regex(PERCENT_PATTERN, "cards.validation.interest")
  .transform((value) => (value === "" ? null : Math.round(Number(value) * 100)))
  .pipe(z.number().max(5000, "cards.validation.interest").nullable());

function buildCardSchema(accountRequired: boolean) {
  return z.object({
    bank: z.string().trim().min(1, "validation.choose"),
    network: z.string().nullable(),
    last4: z.string().regex(LAST4_PATTERN, "cards.invalidLast4"),
    description: fv.optionalText(120),
    holderName: nullableText(80),
    expiryMonth: fv.optionalInteger(1, 12),
    expiryYear: fv.optionalInteger(2000, 2100),
    closingDay: fv.optionalInteger(1, 31),
    dueDay: fv.optionalInteger(1, 31),
    interest: interestBps,
    creditLimit: fv.optionalMoney(),
    openingDebt: fv.optionalMoney(),
    accountId: accountRequired ? fv.choice() : z.string(),
  });
}

interface CardDialogProps {
  target: CardDialogTarget | null;
  accounts: AccountView[];
  initialKind?: "credit" | "debit";
  onClose: () => void;
  onSaved: (saved: CardView) => Promise<void>;
}

export function CardDialog({ target, accounts, initialKind, onClose, onSaved }: CardDialogProps) {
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
            initialKind={initialKind}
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
  initialKind = "credit",
  onSaved,
}: {
  card: CardView | null;
  accounts: AccountView[];
  initialKind?: "credit" | "debit";
  onSaved: (saved: CardView) => Promise<void>;
}) {
  const { t } = useI18n();
  const id = useId();
  const debitAccounts = accounts.filter((account) => account.type !== "CreditCard");
  const [kind, setKind] = useState<"credit" | "debit">(card?.kind ?? initialKind);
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

  const showCredit = card ? card.kind === "credit" : kind === "credit";
  const accountRequired = !card && kind === "debit";
  const form = useZodForm(buildCardSchema(accountRequired), {
    bank,
    network,
    last4,
    description,
    holderName,
    expiryMonth,
    expiryYear,
    closingDay: showCredit ? closingDay : "",
    dueDay: showCredit ? dueDay : "",
    interest: showCredit ? interestPct : "",
    creditLimit: showCredit ? creditLimit : "",
    openingDebt: showCredit && !card ? openingDebt : "",
    accountId: accountId ?? "",
  });

  const networkItems = [
    ...NETWORKS.map((value) => ({ value, label: value === "amex" ? "Amex" : capitalize(value) })),
    { value: "other", label: t("cards.network.other") },
  ];
  const accountCreation = useAccountCreation();
  const accountItems = debitAccounts.map((account) => ({ value: account.id, label: account.name }));

  async function submit(values: z.output<ReturnType<typeof buildCardSchema>>) {
    const details = {
      description: values.description,
      bank: values.bank,
      network: values.network,
      last4: values.last4,
      holderName: values.holderName,
      expiryMonth: values.expiryMonth,
      expiryYear: values.expiryYear,
    };
    const creditCycle = {
      closingDay: values.closingDay,
      dueDay: values.dueDay,
      monthlyInterestBps: values.interest,
      creditLimitCents: values.creditLimit,
    };
    setPending(true);
    setError(null);
    try {
      let saved: CardView;
      if (card) {
        ({ item: saved } = await api.updateCard(
          card.id,
          card.kind === "credit" ? { ...details, ...creditCycle } : details,
        ));
      } else {
        const body: CreateCardInput =
          kind === "credit"
            ? {
                kind,
                ...details,
                ...creditCycle,
                openingDebtCents: values.openingDebt ?? 0,
              }
            : { kind, ...details, accountId: values.accountId };
        ({ item: saved } = await api.createCard(body));
      }
      await onSaved(saved);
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
          <Field className="col-span-2 sm:col-span-1" data-invalid={form.invalid("bank")}>
            <FieldLabel htmlFor={form.field("bank").id}>{t("cards.field.bank")}</FieldLabel>
            <BankSelect
              {...form.select("bank")}
              value={bank}
              onChange={(next) => {
                setBank(next);
                form.edit("bank");
              }}
            />
            <FieldError id={form.errorId("bank")}>{form.error("bank")}</FieldError>
          </Field>
          <Field className="col-span-2 sm:col-span-1">
            <FieldLabel htmlFor={`${id}-network`}>{t("cards.field.network")}</FieldLabel>
            <Select items={networkItems} value={network} onValueChange={setNetwork}>
              <SelectTrigger id={`${id}-network`} className="w-full">
                <SelectValue placeholder={t("cards.field.networkPlaceholder")} />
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
          <Field className="col-span-2 sm:col-span-1" data-invalid={form.invalid("last4")}>
            <FieldLabel htmlFor={form.field("last4").id}>{t("cards.field.last4")}</FieldLabel>
            <Input
              {...form.field("last4")}
              required
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              className="tabular-nums"
              placeholder={t("cards.field.last4Placeholder")}
              aria-describedby={[form.field("last4")["aria-describedby"], `${id}-last4-hint`]
                .filter(Boolean)
                .join(" ")}
              value={last4}
              onChange={(event) => setLast4(event.target.value.replace(/\D/g, ""))}
            />
            <FieldDescription id={`${id}-last4-hint`}>
              {t("cards.field.last4Hint")}
            </FieldDescription>
            <FieldError id={form.errorId("last4")}>{form.error("last4")}</FieldError>
          </Field>
          <Field className="col-span-2" data-invalid={form.invalid("description")}>
            <FieldLabel htmlFor={form.field("description").id}>
              {t("cards.field.description")}
            </FieldLabel>
            <Textarea
              {...form.field("description")}
              maxLength={120}
              rows={2}
              placeholder={t("cards.field.descriptionPlaceholder")}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
            <FieldError id={form.errorId("description")}>{form.error("description")}</FieldError>
          </Field>
          <Field className="col-span-2" data-invalid={form.invalid("holderName")}>
            <FieldLabel htmlFor={form.field("holderName").id}>{t("cards.field.holder")}</FieldLabel>
            <Input
              {...form.field("holderName")}
              maxLength={80}
              autoComplete="off"
              placeholder={t("cards.field.holderPlaceholder")}
              value={holderName}
              onChange={(event) => setHolderName(event.target.value)}
            />
            <FieldError id={form.errorId("holderName")}>{form.error("holderName")}</FieldError>
          </Field>
          <Field data-invalid={form.invalid("expiryMonth")}>
            <FieldLabel htmlFor={form.field("expiryMonth").id}>
              {t("cards.field.expiryMonth")}
            </FieldLabel>
            <Input
              {...form.field("expiryMonth")}
              inputMode="numeric"
              className="tabular-nums"
              placeholder={t("cards.field.expiryMonthPlaceholder")}
              value={expiryMonth}
              onChange={(event) => setExpiryMonth(event.target.value)}
            />
            <FieldError id={form.errorId("expiryMonth")}>{form.error("expiryMonth")}</FieldError>
          </Field>
          <Field data-invalid={form.invalid("expiryYear")}>
            <FieldLabel htmlFor={form.field("expiryYear").id}>
              {t("cards.field.expiryYear")}
            </FieldLabel>
            <Input
              {...form.field("expiryYear")}
              inputMode="numeric"
              className="tabular-nums"
              placeholder={t("cards.field.expiryYearPlaceholder")}
              value={expiryYear}
              onChange={(event) => setExpiryYear(event.target.value)}
            />
            <FieldError id={form.errorId("expiryYear")}>{form.error("expiryYear")}</FieldError>
          </Field>
        </div>

        {showCredit ? (
          <div className="grid grid-cols-2 gap-4">
            <DayField
              form={form}
              name="closingDay"
              label={t("cards.field.closingDay")}
              placeholder={t("cards.field.closingDayPlaceholder")}
              value={closingDay}
              onChange={setClosingDay}
            />
            <DayField
              form={form}
              name="dueDay"
              label={t("cards.field.dueDay")}
              placeholder={t("cards.field.dueDayPlaceholder")}
              value={dueDay}
              onChange={setDueDay}
            />
            <Field data-invalid={form.invalid("interest")}>
              <FieldLabel htmlFor={form.field("interest").id}>
                {t("cards.field.interest")}
              </FieldLabel>
              <Input
                {...form.field("interest")}
                inputMode="decimal"
                className="tabular-nums"
                placeholder={t("cards.field.interestPlaceholder")}
                value={interestPct}
                onChange={(event) => setInterestPct(event.target.value)}
              />
              <FieldError id={form.errorId("interest")}>{form.error("interest")}</FieldError>
            </Field>
            <Field data-invalid={form.invalid("creditLimit")}>
              <FieldLabel htmlFor={form.field("creditLimit").id}>
                {t("cards.field.creditLimit")}
              </FieldLabel>
              <Input
                {...form.field("creditLimit")}
                inputMode="decimal"
                className="tabular-nums"
                placeholder={t("cards.field.creditLimitPlaceholder")}
                value={creditLimit}
                onChange={(event) => setCreditLimit(event.target.value)}
              />
              <FieldError id={form.errorId("creditLimit")}>{form.error("creditLimit")}</FieldError>
            </Field>
            {!card && (
              <Field data-invalid={form.invalid("openingDebt")}>
                <FieldLabel htmlFor={form.field("openingDebt").id}>
                  {t("cards.field.openingDebt")}
                </FieldLabel>
                <Input
                  {...form.field("openingDebt")}
                  inputMode="decimal"
                  className="tabular-nums"
                  placeholder={t("cards.field.openingDebtPlaceholder")}
                  value={openingDebt}
                  onChange={(event) => setOpeningDebt(event.target.value)}
                />
                <FieldError id={form.errorId("openingDebt")}>
                  {form.error("openingDebt")}
                </FieldError>
              </Field>
            )}
          </div>
        ) : (
          !card && (
            <Field data-invalid={form.invalid("accountId")}>
              <FieldLabel htmlFor={form.field("accountId").id}>
                {t("cards.field.account")}
              </FieldLabel>
              <Select
                items={accountItems}
                value={accountId}
                onValueChange={accountCreation.onValueChange((next) => {
                  setAccountId(next);
                  form.edit("accountId");
                })}
              >
                <SelectTrigger {...form.field("accountId")} className="w-full">
                  <SelectValue placeholder={t("cards.field.accountPlaceholder")} />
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
        <Button type="submit" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" />}
          {pending ? t("cards.saving") : card ? t("cards.save") : t("cards.create")}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DayField({
  form,
  name,
  label,
  placeholder,
  value,
  onChange,
}: {
  form: ZodForm;
  name: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field data-invalid={form.invalid(name)}>
      <FieldLabel htmlFor={form.field(name).id}>{label}</FieldLabel>
      <Input
        {...form.field(name)}
        inputMode="numeric"
        className="tabular-nums"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <FieldError id={form.errorId(name)}>{form.error(name)}</FieldError>
    </Field>
  );
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
