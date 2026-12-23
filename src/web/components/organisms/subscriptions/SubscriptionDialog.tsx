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
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useI18n } from "@/i18n";
import type { AccountView, CardView, SubscriptionInput, SubscriptionView } from "@/lib/api";
import { api } from "@/lib/api";
import { fv, useZodForm } from "@/lib/zod-form";
import { useId, useState } from "react";
import { z } from "zod";
import { DueDayField, dueDayForCycle } from "../../molecules/DueDayField";
import { useAccountCreation } from "../accounts/useAccountCreation";
import { useCardCreation } from "../cards/useCardCreation";

export type SubscriptionDialogTarget = "create" | SubscriptionView;

type Cadence = SubscriptionView["cadence"];
type Cycle = SubscriptionView["assignedCycle"];

const CADENCES = ["monthly", "semi_monthly", "annual"] as const;
const CYCLES: Cycle[] = ["Q15", "Q30"];

const subscriptionSchema = z
  .object({
    name: fv.text(100),
    amount: fv.money({ allowZero: false }),
    dueDay: fv.integer(1, 31),
    cadence: z.enum(CADENCES),
    dueMonth: fv.optionalInteger(1, 12),
    paysWith: z.string().regex(/^(card|account):.+$/, "validation.choose"),
  })
  .superRefine((data, context) => {
    if (data.cadence === "annual" && data.dueMonth === null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dueMonth"],
        message: "validation.choose",
      });
    }
  });

interface SubscriptionDialogProps {
  target: SubscriptionDialogTarget | null;
  cards: CardView[];
  accounts: AccountView[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function SubscriptionDialog({
  target,
  cards,
  accounts,
  onClose,
  onSaved,
}: SubscriptionDialogProps) {
  const { t } = useI18n();
  const editing = target !== null && target !== "create" ? target : null;
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t("common.close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>
            {editing
              ? t("subscriptions.editTitle", { name: editing.name })
              : t("subscriptions.createTitle")}
          </DialogTitle>
        </DialogHeader>
        {target !== null && (
          <SubscriptionForm
            key={editing?.id ?? "create"}
            subscription={editing}
            cards={cards}
            accounts={accounts}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SubscriptionForm({
  subscription,
  cards,
  accounts,
  onSaved,
}: {
  subscription: SubscriptionView | null;
  cards: CardView[];
  accounts: AccountView[];
  onSaved: () => Promise<void>;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const [name, setName] = useState(subscription?.name ?? "");
  const [amount, setAmount] = useState(
    subscription ? String(subscription.expectedCents / 100) : "",
  );
  const [cadence, setCadence] = useState<Cadence>(subscription?.cadence ?? "monthly");
  const [cycle, setCycle] = useState<Cycle>(subscription?.assignedCycle ?? "Q15");
  const [dueDay, setDueDay] = useState(
    dueDayForCycle(subscription?.assignedCycle ?? "Q15", subscription?.dueDay.toString() ?? "15"),
  );
  const [dueMonth, setDueMonth] = useState<string | null>(
    subscription?.dueMonth?.toString() ?? "1",
  );
  const cashAccounts = accounts.filter((account) => account.type !== "CreditCard");
  const [paysWith, setPaysWith] = useState<string | null>(
    subscription?.cardId
      ? `card:${subscription.cardId}`
      : `account:${subscription?.accountId ?? cashAccounts[0]?.id ?? ""}`,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useZodForm(subscriptionSchema, {
    name,
    amount,
    dueDay: dueDayForCycle(cycle, dueDay),
    cadence,
    dueMonth: cadence === "annual" ? (dueMonth ?? "") : "",
    paysWith: paysWith ?? "",
  });

  const accountCreation = useAccountCreation();
  const cardCreation = useCardCreation(accounts);
  const choosePaysWith = (next: string | null) => {
    setPaysWith(next);
    form.edit("paysWith");
  };
  const cardItems = cards
    .filter((card) => card.isActive || card.id === subscription?.cardId)
    .map((card) => ({
      value: `card:${card.id}`,
      label: card.label,
    }));
  const accountItems = cashAccounts.map((account) => ({
    value: `account:${account.id}`,
    label: account.name,
  }));
  const monthName = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  const monthItems = Array.from({ length: 12 }, (_, index) => ({
    value: String(index + 1),
    label: monthName.format(Date.UTC(2000, index, 1)),
  }));

  async function submit(values: z.output<typeof subscriptionSchema>) {
    const [kind, targetId = ""] = values.paysWith.split(":");
    const payment = kind === "card" ? { cardId: targetId } : { cardId: null, accountId: targetId };
    const body: SubscriptionInput = {
      name: values.name,
      expectedCents: values.amount,
      cadence: values.cadence,
      assignedCycle: cycle,
      dueDay: values.dueDay,
      dueMonth: values.dueMonth,
      ...payment,
    };
    setPending(true);
    setError(null);
    try {
      if (subscription) await api.updateSubscription(subscription.id, body);
      else await api.createSubscription(body);
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("subscriptions.saveFailed"));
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
          <FieldLabel htmlFor={form.field("name").id}>{t("subscriptions.field.name")}</FieldLabel>
          <Input
            {...form.field("name")}
            required
            maxLength={100}
            autoComplete="off"
            placeholder={t("subscriptions.field.namePlaceholder")}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <FieldError id={form.errorId("name")}>{form.error("name")}</FieldError>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field data-invalid={form.invalid("amount")}>
            <FieldLabel htmlFor={form.field("amount").id}>
              {t("subscriptions.field.amount")}
            </FieldLabel>
            <Input
              {...form.field("amount")}
              inputMode="decimal"
              required
              className="tabular-nums"
              placeholder={t("subscriptions.field.amountPlaceholder")}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <FieldError id={form.errorId("amount")}>{form.error("amount")}</FieldError>
          </Field>
          <DueDayField
            id={`${id}-day`}
            label={t("subscriptions.field.dueDay")}
            hint={t("subscriptions.dueDayHint")}
            cycle={cycle}
            value={dueDay}
            onChange={setDueDay}
          />
        </div>
        <Field>
          <FieldLabel id={`${id}-cadence`}>{t("subscriptions.field.cadence")}</FieldLabel>
          <ToggleGroup
            aria-labelledby={`${id}-cadence`}
            variant="outline"
            value={[cadence]}
            onValueChange={(values) => {
              const next = CADENCES.find((value) => values.includes(value) && value !== cadence);
              if (next) {
                setCadence(next);
                form.edit("dueMonth");
              }
            }}
          >
            {CADENCES.map((value) => (
              <ToggleGroupItem key={value} value={value}>
                {t(`subscriptions.cadence.${value}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>
        {cadence === "annual" && (
          <Field data-invalid={form.invalid("dueMonth")}>
            <FieldLabel htmlFor={form.field("dueMonth").id}>
              {t("subscriptions.field.dueMonth")}
            </FieldLabel>
            <Select
              items={monthItems}
              value={dueMonth}
              onValueChange={(next) => {
                setDueMonth(next);
                form.edit("dueMonth");
              }}
            >
              <SelectTrigger {...form.field("dueMonth")} className="w-full">
                <SelectValue placeholder={t("subscriptions.field.dueMonthPlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {monthItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <FieldError id={form.errorId("dueMonth")}>{form.error("dueMonth")}</FieldError>
          </Field>
        )}
        {cadence !== "semi_monthly" && (
          <Field>
            <FieldLabel id={`${id}-cycle`}>{t("subscriptions.field.cycle")}</FieldLabel>
            <ToggleGroup
              aria-labelledby={`${id}-cycle`}
              variant="outline"
              value={[cycle]}
              onValueChange={(values) => {
                const next = CYCLES.find((value) => values.includes(value) && value !== cycle);
                if (next) {
                  setCycle(next);
                  setDueDay((current) => dueDayForCycle(next, current));
                }
              }}
            >
              {CYCLES.map((value) => (
                <ToggleGroupItem key={value} value={value}>
                  {value}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Field>
        )}
        <Field data-invalid={form.invalid("paysWith")}>
          <FieldLabel htmlFor={form.field("paysWith").id}>
            {t("subscriptions.field.paysWith")}
          </FieldLabel>
          <Select
            items={[...cardItems, ...accountItems]}
            value={paysWith}
            onValueChange={accountCreation.onValueChange(
              cardCreation.onValueChange(choosePaysWith, (card) => choosePaysWith(`card:${card}`)),
              (account) => choosePaysWith(`account:${account}`),
            )}
          >
            <SelectTrigger {...form.field("paysWith")} className="w-full">
              <SelectValue placeholder={t("subscriptions.field.paysWithPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {cardItems.length > 0 && (
                <SelectGroup>
                  <SelectLabel>{t("subscriptions.group.cards")}</SelectLabel>
                  {cardItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
              <SelectGroup>
                <SelectLabel>{t("subscriptions.group.accounts")}</SelectLabel>
                {accountItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
              {cardCreation.option}
              {accountCreation.option}
            </SelectContent>
          </Select>
          {cardCreation.dialog}
          {accountCreation.dialog}
          <FieldError id={form.errorId("paysWith")}>{form.error("paysWith")}</FieldError>
        </Field>
      </FieldGroup>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <DialogClose render={<Button variant="outline" disabled={pending} />}>
          {t("subscriptions.cancel")}
        </DialogClose>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" />}
          {pending
            ? t("subscriptions.saving")
            : subscription
              ? t("subscriptions.save")
              : t("subscriptions.create")}
        </Button>
      </DialogFooter>
    </form>
  );
}
