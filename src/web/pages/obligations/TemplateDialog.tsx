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
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useI18n } from "@/i18n";
import {
  type AccountView,
  type CardView,
  type ObligationTypeView,
  type TemplateView,
  api,
} from "@/lib/api";
import { dollarsToCents } from "@/lib/utils";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { DueDayField, dueDayForCycle } from "./DueDayField";
import { localizeTypeName } from "./form";

type Cycle = TemplateView["assignedCycle"];
type Cadence = "semi_monthly" | "monthly" | "annual";

const CYCLES: Cycle[] = ["Q15", "Q30"];
const CADENCES: Cadence[] = ["monthly", "semi_monthly", "annual"];

export type TemplateTarget = { createWithType: string } | TemplateView;

const isEditingTarget = (target: TemplateTarget | null): target is TemplateView =>
  target !== null && "id" in target;

interface TemplateDialogProps {
  target: TemplateTarget | null;
  obligationTypes: ObligationTypeView[];
  accounts: AccountView[];
  cards: CardView[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}

interface Option {
  value: string;
  label: string;
}

function OptionSelect({
  id,
  value,
  onChange,
  groups,
}: {
  id: string;
  value: string | null;
  onChange: (value: string | null) => void;
  groups: { label?: string; items: Option[] }[];
}) {
  const items = groups.flatMap((group) => group.items);
  return (
    <Select items={items} value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {groups
          .filter((group) => group.items.length > 0)
          .map((group) => (
            <SelectGroup key={group.label ?? "items"}>
              {group.label && <SelectLabel>{group.label}</SelectLabel>}
              {group.items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
      </SelectContent>
    </Select>
  );
}

function ChoiceGroup<T extends string>({
  labelId,
  value,
  options,
  onChange,
  render,
}: {
  labelId: string;
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
  render: (value: T) => ReactNode;
}) {
  return (
    <ToggleGroup
      aria-labelledby={labelId}
      variant="outline"
      value={[value]}
      onValueChange={(values) => {
        const next = options.find((option) => values.includes(option) && option !== value);
        if (next) onChange(next);
      }}
    >
      {options.map((option) => (
        <ToggleGroupItem key={option} value={option}>
          {render(option)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export function TemplateDialog({ target, onClose, ...formProps }: TemplateDialogProps) {
  const { t } = useI18n();
  const editing = isEditingTarget(target) ? target : null;
  const creatingType =
    target !== null && !editing
      ? formProps.obligationTypes.find(
          (type) => type.id === (target as { createWithType: string }).createWithType,
        )
      : undefined;
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t("common.close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>
            {editing
              ? t("obligations.editTitle", { name: editing.name })
              : creatingType
                ? t("obligations.createTitleKind", {
                    kind: localizeTypeName(t, creatingType.slug, creatingType.name),
                  })
                : t("obligations.createTitle")}
          </DialogTitle>
        </DialogHeader>
        {target !== null && (
          <TemplateForm
            key={editing?.id ?? "create"}
            editing={editing}
            createWithType={creatingType?.id ?? null}
            {...formProps}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TemplateForm({
  editing,
  obligationTypes,
  accounts,
  cards,
  onSaved,
  createWithType,
}: Omit<TemplateDialogProps, "target" | "onClose"> & {
  editing: TemplateView | null;
  createWithType: string | null;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const cashAccounts = accounts.filter((account) => account.type !== "CreditCard");
  const activeCards = cards.filter((card) => card.isActive);

  const [name, setName] = useState(editing?.name ?? "");
  const obligationTypeId =
    editing?.obligationTypeId ??
    createWithType ??
    obligationTypes.find((type) => type.slug === "services")?.id ??
    null;
  const [assignedCycle, setAssignedCycle] = useState<Cycle>(editing?.assignedCycle ?? "Q15");
  const [expected, setExpected] = useState(editing ? (editing.expectedCents / 100).toFixed(2) : "");
  const [dueDay, setDueDay] = useState(
    dueDayForCycle(assignedCycle, String(editing?.dueDay ?? 15)),
  );
  const [maxGraceDays, setMaxGraceDays] = useState(String(editing?.maxGraceDays ?? 0));
  const [cadence, setCadence] = useState<Cadence>("monthly");
  const [dueMonth, setDueMonth] = useState<string | null>("1");
  const handlerKind = obligationTypes.find((type) => type.id === obligationTypeId)?.handlerKind;
  const isAccountType = handlerKind === "account";
  const [category, setCategory] = useState(isAccountType ? "Transfers" : "Utilities");
  const [paysWith, setPaysWith] = useState<string | null>(
    cashAccounts[0] ? `account:${cashAccounts[0].id}` : null,
  );
  const [cardId, setCardId] = useState<string | null>(activeCards[0]?.id ?? null);
  const [payFromId, setPayFromId] = useState<string | null>(cashAccounts[0]?.id ?? null);
  const [destinationId, setDestinationId] = useState<string | null>(
    cashAccounts.find((account) => account.id !== cashAccounts[0]?.id)?.id ?? null,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isCardType = handlerKind === "card";
  const selectedCard = activeCards.find((card) => card.id === cardId);
  const cardItems = activeCards.map((card) => ({
    value: card.id,
    label: card.label,
  }));
  const accountItems = cashAccounts.map((account) => ({ value: account.id, label: account.name }));
  const destinationItems = accountItems.filter((item) => item.value !== payFromId);
  const monthName = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  const monthItems = Array.from({ length: 12 }, (_, index) => ({
    value: String(index + 1),
    label: monthName.format(Date.UTC(2000, index, 1)),
  }));

  function paymentFields() {
    if (isCardType) {
      return {
        type: "Transfer" as const,
        category: "Debt",
        cardId: cardId ?? undefined,
        accountId: payFromId ?? undefined,
      };
    }
    if (isAccountType) {
      return {
        type: "Transfer" as const,
        category: category.trim() || "Transfers",
        accountId: payFromId ?? undefined,
        counterpartyAccountId: destinationId,
      };
    }
    const [kind, targetId = ""] = (paysWith ?? "").split(":");
    return {
      type: "RealExpense" as const,
      category: category.trim() || "Utilities",
      ...(kind === "card" ? { cardId: targetId } : { accountId: targetId }),
    };
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const expectedCents = dollarsToCents(expected);
    if (expectedCents === null || expectedCents < 0) {
      setError(t("obligations.invalidExpected"));
      return;
    }
    const common = {
      name: name.trim(),
      expectedCents,
      assignedCycle,
      dueDay: Number(dueDayForCycle(assignedCycle, dueDay)),
      maxGraceDays: Math.min(30, Math.max(0, Number(maxGraceDays) || 0)),
    };
    setPending(true);
    setError(null);
    try {
      if (editing) {
        await api.updateTemplate(editing.id, common);
      } else {
        await api.createTemplate({
          ...common,
          obligationTypeId: obligationTypeId ?? undefined,
          cadence,
          dueMonth: cadence === "annual" ? Number(dueMonth) : null,
          ...paymentFields(),
        });
      }
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("obligations.saveFailed"));
      setPending(false);
    }
  }

  const missingCard = !editing && isCardType && !cardId;
  const missingDestination = !editing && isAccountType && (!payFromId || !destinationId);

  function changePayFrom(next: string | null) {
    setPayFromId(next);
    if (next === destinationId) {
      setDestinationId(cashAccounts.find((account) => account.id !== next)?.id ?? null);
    }
  }

  function changeCycle(next: Cycle) {
    setAssignedCycle(next);
    setDueDay((current) => dueDayForCycle(next, current));
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-6">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>{t("obligations.field.name")}</FieldLabel>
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
            <FieldLabel htmlFor={`${id}-expected`}>{t("obligations.field.expected")}</FieldLabel>
            <Input
              id={`${id}-expected`}
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              required
              className="tabular-nums"
              value={expected}
              onChange={(event) => setExpected(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel id={`${id}-cycle`}>{t("obligations.field.cycle")}</FieldLabel>
            <ChoiceGroup
              labelId={`${id}-cycle`}
              value={assignedCycle}
              options={CYCLES}
              onChange={changeCycle}
              render={(value) => value}
            />
          </Field>
          <DueDayField
            id={`${id}-day`}
            label={t("obligations.field.dueDay")}
            hint={t("obligations.dueDayHint")}
            cycle={assignedCycle}
            value={dueDay}
            onChange={setDueDay}
          />
          <Field>
            <FieldLabel htmlFor={`${id}-grace`}>{t("obligations.field.grace")}</FieldLabel>
            <Input
              id={`${id}-grace`}
              type="number"
              inputMode="numeric"
              min="0"
              max="30"
              className="tabular-nums"
              value={maxGraceDays}
              onChange={(event) => setMaxGraceDays(event.target.value)}
            />
          </Field>
        </div>
        {!editing && (
          <>
            <Field>
              <FieldLabel id={`${id}-cadence`}>{t("obligations.field.cadence")}</FieldLabel>
              <ChoiceGroup
                labelId={`${id}-cadence`}
                value={cadence}
                options={CADENCES}
                onChange={setCadence}
                render={(value) => t(`obligations.cadence.${value}`)}
              />
            </Field>
            {cadence === "annual" && (
              <Field>
                <FieldLabel htmlFor={`${id}-month`}>{t("obligations.field.dueMonth")}</FieldLabel>
                <OptionSelect
                  id={`${id}-month`}
                  value={dueMonth}
                  onChange={setDueMonth}
                  groups={[{ items: monthItems }]}
                />
              </Field>
            )}
            {isAccountType ? (
              <>
                <Field>
                  <FieldLabel htmlFor={`${id}-from`}>{t("obligations.field.payFrom")}</FieldLabel>
                  <OptionSelect
                    id={`${id}-from`}
                    value={payFromId}
                    onChange={changePayFrom}
                    groups={[{ items: accountItems }]}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-destination`}>
                    {t("obligations.field.destination")}
                  </FieldLabel>
                  {destinationItems.length > 0 ? (
                    <OptionSelect
                      id={`${id}-destination`}
                      value={destinationId}
                      onChange={setDestinationId}
                      groups={[{ items: destinationItems }]}
                    />
                  ) : (
                    <FieldDescription>{t("obligations.noDestination")}</FieldDescription>
                  )}
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-category`}>
                    {t("obligations.field.category")}
                  </FieldLabel>
                  <Input
                    id={`${id}-category`}
                    maxLength={64}
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                  />
                </Field>
              </>
            ) : isCardType ? (
              <>
                <Field>
                  <FieldLabel htmlFor={`${id}-card`}>{t("obligations.field.card")}</FieldLabel>
                  {cardItems.length > 0 ? (
                    <OptionSelect
                      id={`${id}-card`}
                      value={cardId}
                      onChange={setCardId}
                      groups={[{ items: cardItems }]}
                    />
                  ) : (
                    <FieldDescription>
                      {t("obligations.noCards")} <a href="#/cards">{t("nav.cards")}</a>
                    </FieldDescription>
                  )}
                </Field>
                {selectedCard?.kind === "credit" && (
                  <Field>
                    <FieldLabel htmlFor={`${id}-from`}>{t("obligations.field.payFrom")}</FieldLabel>
                    <OptionSelect
                      id={`${id}-from`}
                      value={payFromId}
                      onChange={setPayFromId}
                      groups={[{ items: accountItems }]}
                    />
                  </Field>
                )}
              </>
            ) : (
              <>
                <Field>
                  <FieldLabel htmlFor={`${id}-pays`}>{t("obligations.field.paysWith")}</FieldLabel>
                  <OptionSelect
                    id={`${id}-pays`}
                    value={paysWith}
                    onChange={setPaysWith}
                    groups={[
                      {
                        label: t("obligations.group.cards"),
                        items: cardItems.map((item) => ({ ...item, value: `card:${item.value}` })),
                      },
                      {
                        label: t("obligations.group.accounts"),
                        items: accountItems.map((item) => ({
                          ...item,
                          value: `account:${item.value}`,
                        })),
                      },
                    ]}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-category`}>
                    {t("obligations.field.category")}
                  </FieldLabel>
                  <Input
                    id={`${id}-category`}
                    maxLength={64}
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                  />
                </Field>
              </>
            )}
          </>
        )}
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
        <Button type="submit" disabled={pending || missingCard || missingDestination}>
          {pending && <Spinner data-icon="inline-start" />}
          {pending
            ? t("obligations.saving")
            : editing
              ? t("obligations.save")
              : t("obligations.create")}
        </Button>
      </DialogFooter>
    </form>
  );
}
