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
import {
  type AccountView,
  type CardView,
  type ObligationTypeView,
  type TemplateView,
  api,
} from "@/lib/api";
import { type ZodForm, fv, useZodForm } from "@/lib/zod-form";
import { type ReactNode, useId, useState } from "react";
import { z } from "zod";
import { DueDayField, dueDayForCycle } from "../../molecules/DueDayField";
import { useAccountCreation } from "../accounts/useAccountCreation";
import { useCardCreation } from "../cards/useCardCreation";
import { CategorySelect } from "../categories/CategorySelect";
import { localizeTypeName } from "./form";

type Cycle = TemplateView["assignedCycle"];
type Cadence = "semi_monthly" | "monthly" | "annual";

const CYCLES: Cycle[] = ["Q15", "Q30"];
const CADENCES: Cadence[] = ["monthly", "semi_monthly", "annual"];

type TemplateMode = "edit" | "card" | "creditCard" | "account" | "payment";

function templateSchema(mode: TemplateMode) {
  return z
    .object({
      name: fv.text(100),
      expected: fv.money(),
      dueDay: fv.integer(1, 31),
      maxGraceDays: fv.optionalInteger(0, 30),
      cadence: z.enum(CADENCES as [Cadence, ...Cadence[]]),
      dueMonth: z.string(),
      cardId: z.string(),
      payFromId: z.string(),
      destinationId: z.string(),
      paysWith: z.string(),
    })
    .superRefine((values, ctx) => {
      const requireChoice = (
        field: "dueMonth" | "cardId" | "payFromId" | "destinationId" | "paysWith",
      ) => {
        if (!values[field]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [field],
            message: "validation.choose",
          });
        }
      };
      if (mode === "edit") return;
      if (values.cadence === "annual") requireChoice("dueMonth");
      if (mode === "card" || mode === "creditCard") requireChoice("cardId");
      if (mode === "creditCard" || mode === "account") requireChoice("payFromId");
      if (mode === "account") requireChoice("destinationId");
      if (mode === "payment") requireChoice("paysWith");
    });
}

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
  form,
  name,
  placeholder,
  value,
  onChange,
  groups,
  footer,
}: {
  form: ZodForm;
  name: string;
  placeholder: string;
  value: string | null;
  onChange: (value: string | null) => void;
  groups: { label?: string; items: Option[] }[];
  footer?: ReactNode;
}) {
  const items = groups.flatMap((group) => group.items);
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(next) => {
        form.edit(name);
        onChange(next);
      }}
    >
      <SelectTrigger {...form.field(name)} className="w-full">
        <SelectValue placeholder={placeholder} />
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
        {footer}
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
    editing
      ? editing.cardId
        ? `card:${editing.cardId}`
        : `account:${editing.accountId}`
      : cashAccounts[0]
        ? `account:${cashAccounts[0].id}`
        : null,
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
  const accountCreation = useAccountCreation();
  const cardCreation = useCardCreation(accounts);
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
    return {
      type: "RealExpense" as const,
      category: category.trim() || "Utilities",
      ...paysWithFields(),
    };
  }

  function paysWithFields() {
    const [kind, targetId = ""] = (paysWith ?? "").split(":");
    return kind === "card" ? { cardId: targetId } : { accountId: targetId, cardId: null };
  }

  const mode: TemplateMode = editing
    ? "edit"
    : isCardType
      ? selectedCard?.kind === "credit"
        ? "creditCard"
        : "card"
      : isAccountType
        ? "account"
        : "payment";
  const form = useZodForm(templateSchema(mode), {
    name,
    expected,
    dueDay: dueDayForCycle(assignedCycle, dueDay),
    maxGraceDays,
    cadence,
    dueMonth: dueMonth ?? "",
    cardId: cardId ?? "",
    payFromId: payFromId ?? "",
    destinationId: destinationId ?? "",
    paysWith: paysWith ?? "",
  });

  async function submit(values: z.output<ReturnType<typeof templateSchema>>) {
    const common = {
      name: values.name,
      expectedCents: values.expected,
      assignedCycle,
      dueDay: values.dueDay,
      maxGraceDays: values.maxGraceDays ?? 0,
    };
    setPending(true);
    setError(null);
    try {
      if (editing) {
        await api.updateTemplate(editing.id, {
          ...common,
          ...(isCardType || isAccountType ? {} : paysWithFields()),
        });
      } else {
        await api.createTemplate({
          ...common,
          obligationTypeId: obligationTypeId ?? undefined,
          cadence,
          dueMonth: cadence === "annual" ? Number(values.dueMonth) : null,
          ...paymentFields(),
        });
      }
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("obligations.saveFailed"));
      setPending(false);
    }
  }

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

  const paysWithField = (
    <Field data-invalid={form.invalid("paysWith")}>
      <FieldLabel htmlFor={form.field("paysWith").id}>{t("obligations.field.paysWith")}</FieldLabel>
      <OptionSelect
        form={form}
        name="paysWith"
        placeholder={t("obligations.placeholder.paysWith")}
        value={paysWith}
        onChange={accountCreation.onValueChange(
          cardCreation.onValueChange(setPaysWith, (card) => setPaysWith(`card:${card}`)),
          (account) => setPaysWith(`account:${account}`),
        )}
        footer={
          <>
            {cardCreation.option}
            {accountCreation.option}
          </>
        }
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
      <FieldError id={form.errorId("paysWith")}>{form.error("paysWith")}</FieldError>
    </Field>
  );

  return (
    <form
      ref={form.formRef}
      noValidate
      onSubmit={form.handleSubmit(submit)}
      className="flex flex-col gap-6"
    >
      <FieldGroup>
        <Field data-invalid={form.invalid("name")}>
          <FieldLabel htmlFor={form.field("name").id}>{t("obligations.field.name")}</FieldLabel>
          <Input
            {...form.field("name")}
            required
            maxLength={100}
            autoComplete="off"
            placeholder={t("obligations.placeholder.name")}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <FieldError id={form.errorId("name")}>{form.error("name")}</FieldError>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field data-invalid={form.invalid("expected")}>
            <FieldLabel htmlFor={form.field("expected").id}>
              {t("obligations.field.expected")}
            </FieldLabel>
            <Input
              {...form.field("expected")}
              type="text"
              inputMode="decimal"
              required
              className="tabular-nums"
              placeholder={t("obligations.placeholder.amount")}
              value={expected}
              onChange={(event) => setExpected(event.target.value)}
            />
            <FieldError id={form.errorId("expected")}>{form.error("expected")}</FieldError>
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
          <Field data-invalid={form.invalid("maxGraceDays")}>
            <FieldLabel htmlFor={form.field("maxGraceDays").id}>
              {t("obligations.field.grace")}
            </FieldLabel>
            <Input
              {...form.field("maxGraceDays")}
              type="text"
              inputMode="numeric"
              className="tabular-nums"
              placeholder={t("obligations.placeholder.grace")}
              value={maxGraceDays}
              onChange={(event) => setMaxGraceDays(event.target.value)}
            />
            <FieldError id={form.errorId("maxGraceDays")}>{form.error("maxGraceDays")}</FieldError>
          </Field>
        </div>
        {editing && !isCardType && !isAccountType && paysWithField}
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
              <Field data-invalid={form.invalid("dueMonth")}>
                <FieldLabel htmlFor={form.field("dueMonth").id}>
                  {t("obligations.field.dueMonth")}
                </FieldLabel>
                <OptionSelect
                  form={form}
                  name="dueMonth"
                  placeholder={t("obligations.placeholder.month")}
                  value={dueMonth}
                  onChange={setDueMonth}
                  groups={[{ items: monthItems }]}
                />
                <FieldError id={form.errorId("dueMonth")}>{form.error("dueMonth")}</FieldError>
              </Field>
            )}
            {isAccountType ? (
              <>
                <Field data-invalid={form.invalid("payFromId")}>
                  <FieldLabel htmlFor={form.field("payFromId").id}>
                    {t("obligations.field.payFrom")}
                  </FieldLabel>
                  <OptionSelect
                    form={form}
                    name="payFromId"
                    placeholder={t("obligations.placeholder.account")}
                    value={payFromId}
                    onChange={accountCreation.onValueChange(changePayFrom)}
                    footer={accountCreation.option}
                    groups={[{ items: accountItems }]}
                  />
                  <FieldError id={form.errorId("payFromId")}>{form.error("payFromId")}</FieldError>
                </Field>
                <Field data-invalid={form.invalid("destinationId")}>
                  <FieldLabel htmlFor={form.field("destinationId").id}>
                    {t("obligations.field.destination")}
                  </FieldLabel>
                  <OptionSelect
                    form={form}
                    name="destinationId"
                    placeholder={t("obligations.placeholder.account")}
                    value={destinationId}
                    onChange={accountCreation.onValueChange(setDestinationId)}
                    footer={accountCreation.option}
                    groups={[{ items: destinationItems }]}
                  />
                  <FieldError id={form.errorId("destinationId")}>
                    {form.error("destinationId")}
                  </FieldError>
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-category`}>
                    {t("obligations.field.category")}
                  </FieldLabel>
                  <CategorySelect id={`${id}-category`} value={category} onChange={setCategory} />
                </Field>
              </>
            ) : isCardType ? (
              <>
                <Field data-invalid={form.invalid("cardId")}>
                  <FieldLabel htmlFor={form.field("cardId").id}>
                    {t("obligations.field.card")}
                  </FieldLabel>
                  <OptionSelect
                    form={form}
                    name="cardId"
                    placeholder={t("obligations.placeholder.card")}
                    value={cardId}
                    onChange={cardCreation.onValueChange(setCardId)}
                    footer={cardCreation.option}
                    groups={[{ items: cardItems }]}
                  />
                  <FieldError id={form.errorId("cardId")}>{form.error("cardId")}</FieldError>
                </Field>
                {selectedCard?.kind === "credit" && (
                  <Field data-invalid={form.invalid("payFromId")}>
                    <FieldLabel htmlFor={form.field("payFromId").id}>
                      {t("obligations.field.payFrom")}
                    </FieldLabel>
                    <OptionSelect
                      form={form}
                      name="payFromId"
                      placeholder={t("obligations.placeholder.account")}
                      value={payFromId}
                      onChange={accountCreation.onValueChange(setPayFromId)}
                      footer={accountCreation.option}
                      groups={[{ items: accountItems }]}
                    />
                    <FieldError id={form.errorId("payFromId")}>
                      {form.error("payFromId")}
                    </FieldError>
                  </Field>
                )}
              </>
            ) : (
              <>
                {paysWithField}
                <Field>
                  <FieldLabel htmlFor={`${id}-category`}>
                    {t("obligations.field.category")}
                  </FieldLabel>
                  <CategorySelect id={`${id}-category`} value={category} onChange={setCategory} />
                </Field>
              </>
            )}
          </>
        )}
      </FieldGroup>
      {cardCreation.dialog}
      {accountCreation.dialog}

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
            ? t("obligations.saving")
            : editing
              ? t("obligations.save")
              : t("obligations.create")}
        </Button>
      </DialogFooter>
    </form>
  );
}
