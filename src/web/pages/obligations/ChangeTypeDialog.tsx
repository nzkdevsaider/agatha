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
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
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
import { type FormEvent, useId, useState } from "react";
import { OBLIGATION_KINDS } from "./ObligationKindDialog";
import { localizeTypeName } from "./form";

interface Option {
  value: string;
  label: string;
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
  const id = useId();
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
  const cardItems = activeCards.map((card) => ({ value: card.id, label: card.label }));
  const accountItems = cashAccounts.map((account) => ({ value: account.id, label: account.name }));
  const destinationItems = accountItems.filter((item) => item.value !== payFromId);

  function changePayFrom(next: string | null) {
    setPayFromId(next);
    if (next === destinationId) {
      setDestinationId(cashAccounts.find((account) => account.id !== next)?.id ?? null);
    }
  }

  function buildBody(): ChangeTemplateTypeInput | null {
    if (!typeId) return null;
    if (isCards) {
      if (!cardId) return null;
      return {
        obligationTypeId: typeId,
        cardId,
        ...(selectedCard?.kind === "credit" && payFromId ? { accountId: payFromId } : {}),
      };
    }
    if (isAccounts) {
      if (!payFromId || !destinationId) return null;
      return {
        obligationTypeId: typeId,
        accountId: payFromId,
        counterpartyAccountId: destinationId,
      };
    }
    if (isSubscriptions) {
      const [kind, targetId = ""] = (paysWith ?? "").split(":");
      return kind === "card"
        ? { obligationTypeId: typeId, cardId: targetId }
        : { obligationTypeId: typeId, cardId: null, accountId: targetId };
    }
    return { obligationTypeId: typeId };
  }

  const body = buildBody();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!body) return;
    setPending(true);
    setError(null);
    try {
      const result = await api.changeTemplateType(template.id, body);
      await onChanged(result.relinkedTransactions);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("obligations.changeTypeFailed"));
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-6">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${id}-type`}>{t("obligations.field.newType")}</FieldLabel>
          <OptionSelect
            id={`${id}-type`}
            value={typeId}
            onChange={setTypeId}
            groups={[{ items: typeItems }]}
          />
        </Field>
        {isCards && (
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
        )}
        {isAccounts && (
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
          </>
        )}
        {isSubscriptions && (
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
                  items: accountItems.map((item) => ({ ...item, value: `account:${item.value}` })),
                },
              ]}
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
          {t("obligations.cancel")}
        </DialogClose>
        <Button type="submit" disabled={pending || !body}>
          {pending && <Spinner data-icon="inline-start" />}
          {pending ? t("obligations.changeTypeSaving") : t("obligations.changeTypeConfirm")}
        </Button>
      </DialogFooter>
    </form>
  );
}
