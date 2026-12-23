import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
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
import { useI18n } from "@/i18n";
import {
  type AccountView,
  type CardView,
  type ChangeTemplateTypeInput,
  type ObligationTypeView,
  type TemplateView,
  api,
} from "@/lib/api";
import { type ZodForm, fv, useZodForm } from "@/lib/zod-form";
import { type ReactNode, useState } from "react";
import { z } from "zod";
import { useAccountCreation } from "../accounts/useAccountCreation";
import { useCardCreation } from "../cards/useCardCreation";
import { OBLIGATION_KINDS } from "./ObligationKindDialog";
import { localizeTypeName } from "./form";

interface Option {
  value: string;
  label: string;
}

type ChangeTypeMode = "card" | "account" | "subscription" | "plain";

function changeTypeSchema(mode: ChangeTypeMode) {
  return z
    .object({
      typeId: fv.choice(),
      cardId: z.string(),
      payFromId: z.string(),
      destinationId: z.string(),
      paysWith: z.string(),
    })
    .superRefine((values, ctx) => {
      const requireChoice = (field: "cardId" | "payFromId" | "destinationId" | "paysWith") => {
        if (!values[field]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [field],
            message: "validation.choose",
          });
        }
      };
      if (mode === "card") requireChoice("cardId");
      if (mode === "account") {
        requireChoice("payFromId");
        requireChoice("destinationId");
      }
      if (mode === "subscription") requireChoice("paysWith");
    });
}

interface ChangeTypeDialogProps {
  template: TemplateView | null;
  obligationTypes: ObligationTypeView[];
  accounts: AccountView[];
  cards: CardView[];
  onClose: () => void;
  onChanged: (relinkedTransactions: number) => Promise<void>;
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

export function ChangeTypeDialog({ template, onClose, ...formProps }: ChangeTypeDialogProps) {
  const { t } = useI18n();
  return (
    <Dialog open={template !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t("common.close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>
            {t("obligations.changeTypeTitle", { name: template?.name ?? "" })}
          </DialogTitle>
          <DialogDescription>{t("obligations.changeTypeNote")}</DialogDescription>
        </DialogHeader>
        {template && <ChangeTypeForm key={template.id} template={template} {...formProps} />}
      </DialogContent>
    </Dialog>
  );
}

function ChangeTypeForm({
  template,
  obligationTypes,
  accounts,
  cards,
  onChanged,
}: Omit<ChangeTypeDialogProps, "template" | "onClose"> & { template: TemplateView }) {
  const { t } = useI18n();
  const cashAccounts = accounts.filter((account) => account.type !== "CreditCard");
  const activeCards = cards.filter((card) => card.isActive);
  const orderedTypes = OBLIGATION_KINDS.flatMap((kind) => {
    const type = obligationTypes.find((item) => item.slug === kind);
    return type ? [type] : [];
  });

  const initialPayFrom = cashAccounts.find((account) => account.id === template.accountId)
    ? template.accountId
    : (cashAccounts[0]?.id ?? null);
  const [typeId, setTypeId] = useState<string | null>(
    orderedTypes.find((type) => type.id !== template.obligationTypeId)?.id ?? null,
  );
  const [cardId, setCardId] = useState<string | null>(
    template.cardId ?? activeCards[0]?.id ?? null,
  );
  const [payFromId, setPayFromId] = useState<string | null>(initialPayFrom);
  const [destinationId, setDestinationId] = useState<string | null>(
    cashAccounts.find(
      (account) => account.id === template.counterpartyAccountId && account.id !== initialPayFrom,
    )?.id ??
      cashAccounts.find((account) => account.id !== initialPayFrom)?.id ??
      null,
  );
  const [paysWith, setPaysWith] = useState<string | null>(
    template.cardId ? `card:${template.cardId}` : `account:${initialPayFrom ?? ""}`,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const target = obligationTypes.find((type) => type.id === typeId);
  const isCards = target?.handlerKind === "card";
  const isAccounts = target?.handlerKind === "account";
  const isSubscriptions = target?.slug === "subscriptions";
  const selectedCard = activeCards.find((card) => card.id === cardId);

  const typeItems = orderedTypes.map((type) => ({
    value: type.id,
    label: localizeTypeName(t, type.slug, type.name),
  }));
  const accountCreation = useAccountCreation();
  const cardCreation = useCardCreation(accounts);
  const cardItems = activeCards.map((card) => ({ value: card.id, label: card.label }));
  const accountItems = cashAccounts.map((account) => ({ value: account.id, label: account.name }));
  const destinationItems = accountItems.filter((item) => item.value !== payFromId);

  function changePayFrom(next: string | null) {
    setPayFromId(next);
    if (next === destinationId) {
      setDestinationId(cashAccounts.find((account) => account.id !== next)?.id ?? null);
    }
  }

  const mode: ChangeTypeMode = isCards
    ? "card"
    : isAccounts
      ? "account"
      : isSubscriptions
        ? "subscription"
        : "plain";
  const form = useZodForm(changeTypeSchema(mode), {
    typeId: typeId ?? "",
    cardId: cardId ?? "",
    payFromId: payFromId ?? "",
    destinationId: destinationId ?? "",
    paysWith: paysWith ?? "",
  });

  function buildBody(
    values: z.output<ReturnType<typeof changeTypeSchema>>,
  ): ChangeTemplateTypeInput {
    const obligationTypeId = values.typeId;
    if (isCards) {
      return {
        obligationTypeId,
        cardId: values.cardId,
        ...(selectedCard?.kind === "credit" && values.payFromId
          ? { accountId: values.payFromId }
          : {}),
      };
    }
    if (isAccounts) {
      return {
        obligationTypeId,
        accountId: values.payFromId,
        counterpartyAccountId: values.destinationId,
      };
    }
    if (isSubscriptions) {
      const [kind, targetId = ""] = values.paysWith.split(":");
      return kind === "card"
        ? { obligationTypeId, cardId: targetId }
        : { obligationTypeId, cardId: null, accountId: targetId };
    }
    return { obligationTypeId };
  }

  async function submit(values: z.output<ReturnType<typeof changeTypeSchema>>) {
    setPending(true);
    setError(null);
    try {
      const result = await api.changeTemplateType(template.id, buildBody(values));
      await onChanged(result.relinkedTransactions);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("obligations.changeTypeFailed"));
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
        <Field data-invalid={form.invalid("typeId")}>
          <FieldLabel htmlFor={form.field("typeId").id}>
            {t("obligations.field.newType")}
          </FieldLabel>
          <OptionSelect
            form={form}
            name="typeId"
            placeholder={t("obligations.placeholder.type")}
            value={typeId}
            onChange={setTypeId}
            groups={[{ items: typeItems }]}
          />
          <FieldError id={form.errorId("typeId")}>{form.error("typeId")}</FieldError>
        </Field>
        {isCards && (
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
                <FieldError id={form.errorId("payFromId")}>{form.error("payFromId")}</FieldError>
              </Field>
            )}
          </>
        )}
        {isAccounts && (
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
          </>
        )}
        {isSubscriptions && (
          <Field data-invalid={form.invalid("paysWith")}>
            <FieldLabel htmlFor={form.field("paysWith").id}>
              {t("obligations.field.paysWith")}
            </FieldLabel>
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
                  items: accountItems.map((item) => ({ ...item, value: `account:${item.value}` })),
                },
              ]}
            />
            <FieldError id={form.errorId("paysWith")}>{form.error("paysWith")}</FieldError>
          </Field>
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
          {pending ? t("obligations.changeTypeSaving") : t("obligations.changeTypeConfirm")}
        </Button>
      </DialogFooter>
    </form>
  );
}
