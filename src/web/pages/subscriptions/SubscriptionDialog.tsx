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
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useI18n } from "@/i18n";
import type { AccountView, CardView, SubscriptionInput, SubscriptionView } from "@/lib/api";
import { api } from "@/lib/api";
import { dollarsToCents } from "@/lib/utils";
import { type FormEvent, useId, useState } from "react";
import { DueDayField, dueDayForCycle } from "../obligations/DueDayField";

export type SubscriptionDialogTarget = "create" | SubscriptionView;

type Cadence = SubscriptionView["cadence"];
type Cycle = SubscriptionView["assignedCycle"];

const CADENCES: Cadence[] = ["monthly", "semi_monthly", "annual"];
const CYCLES: Cycle[] = ["Q15", "Q30"];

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

  async function submit(event: FormEvent) {
    event.preventDefault();
    const expectedCents = dollarsToCents(amount);
    if (expectedCents === null || expectedCents <= 0) {
      setError(t("subscriptions.invalidAmount"));
      return;
    }
    const [kind, targetId = ""] = (paysWith ?? "").split(":");
    const payment = kind === "card" ? { cardId: targetId } : { cardId: null, accountId: targetId };
    const body: SubscriptionInput = {
      name: name.trim(),
      expectedCents,
      cadence,
      assignedCycle: cycle,
      dueDay: Number(dueDayForCycle(cycle, dueDay)),
      dueMonth: cadence === "annual" ? Number(dueMonth) : null,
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
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-6">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>{t("subscriptions.field.name")}</FieldLabel>
          <Input
            id={`${id}-name`}
            required
            maxLength={100}
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-amount`}>{t("subscriptions.field.amount")}</FieldLabel>
            <Input
              id={`${id}-amount`}
              type="number"
              inputMode="decimal"
              min={0.01}
              step="0.01"
              required
              className="tabular-nums"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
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
              if (next) setCadence(next);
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
          <Field>
            <FieldLabel htmlFor={`${id}-month`}>{t("subscriptions.field.dueMonth")}</FieldLabel>
            <Select items={monthItems} value={dueMonth} onValueChange={setDueMonth}>
              <SelectTrigger id={`${id}-month`} className="w-full">
                <SelectValue />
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
        <Field>
          <FieldLabel htmlFor={`${id}-pays`}>{t("subscriptions.field.paysWith")}</FieldLabel>
          <Select
            items={[...cardItems, ...accountItems]}
            value={paysWith}
            onValueChange={setPaysWith}
          >
            <SelectTrigger id={`${id}-pays`} className="w-full">
              <SelectValue />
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
            </SelectContent>
          </Select>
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
        <Button type="submit" disabled={pending || !paysWith}>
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
