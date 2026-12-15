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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useI18n } from "@/i18n";
import { type AccountView, api } from "@/lib/api";
import { dollarsToCents } from "@/lib/utils";
import { type FormEvent, useId, useState } from "react";

const RECORDABLE_TYPES = ["RealExpense", "Income", "Transfer"] as const;
type RecordableType = (typeof RECORDABLE_TYPES)[number];

interface RecordDialogProps {
  open: boolean;
  accounts: AccountView[];
  today: string;
  onClose: () => void;
  onRecorded: () => Promise<void>;
}

export function RecordDialog({ open, onClose, ...formProps }: RecordDialogProps) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        closeLabel={t("common.close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{t("ledger.recordTitle")}</DialogTitle>
        </DialogHeader>
        {open && <RecordForm {...formProps} />}
      </DialogContent>
    </Dialog>
  );
}

function AccountSelect({
  id,
  accounts,
  value,
  onChange,
}: {
  id: string;
  accounts: AccountView[];
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const items = accounts.map((account) => ({ value: account.id, label: account.name }));
  return (
    <Select items={items} value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

function RecordForm({ accounts, today, onRecorded }: Omit<RecordDialogProps, "open" | "onClose">) {
  const { t } = useI18n();
  const id = useId();
  const [type, setType] = useState<RecordableType>("RealExpense");
  const [accountId, setAccountId] = useState<string | null>(accounts[0]?.id ?? null);
  const counterpartyOptions = accounts.filter((account) => account.id !== accountId);
  const [counterpartyId, setCounterpartyId] = useState<string | null>(null);
  const activeCounterpartyId = counterpartyOptions.some((account) => account.id === counterpartyId)
    ? counterpartyId
    : (counterpartyOptions[0]?.id ?? null);
  const [amount, setAmount] = useState("");
  const [occurredOn, setOccurredOn] = useState(today);
  const [category, setCategory] = useState("Discretionary");
  const [description, setDescription] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const amountCents = dollarsToCents(amount);
    if (amountCents === null || amountCents <= 0 || !accountId) {
      setError(t("ledger.invalidAmount"));
      return;
    }
    setPending(true);
    setError(null);
    try {
      await api.createTransaction({
        accountId,
        counterpartyAccountId:
          type === "Transfer" ? (activeCounterpartyId ?? undefined) : undefined,
        type,
        amountCents,
        category: category.trim(),
        description: description.trim(),
        occurredOn,
      });
      await onRecorded();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("records.requestFailed"));
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-6">
      <FieldGroup>
        <Field>
          <FieldLabel id={`${id}-type`}>{t("ledger.typeLabel")}</FieldLabel>
          <ToggleGroup
            aria-labelledby={`${id}-type`}
            variant="outline"
            value={[type]}
            onValueChange={(values) => {
              const next = RECORDABLE_TYPES.find(
                (value) => values.includes(value) && value !== type,
              );
              if (next) setType(next);
            }}
          >
            {RECORDABLE_TYPES.map((value) => (
              <ToggleGroupItem key={value} value={value}>
                {t(`txType.${value}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-amount`}>{t("ledger.amountLabel")}</FieldLabel>
            <Input
              id={`${id}-amount`}
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              required
              autoFocus
              className="tabular-nums"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-date`}>{t("ledger.dateLabel")}</FieldLabel>
            <Input
              id={`${id}-date`}
              type="date"
              required
              max={today}
              className="tabular-nums"
              value={occurredOn}
              onChange={(event) => setOccurredOn(event.target.value)}
            />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor={`${id}-account`}>{t("ledger.accountLabel")}</FieldLabel>
          <AccountSelect
            id={`${id}-account`}
            accounts={accounts}
            value={accountId}
            onChange={setAccountId}
          />
        </Field>
        {type === "Transfer" && (
          <Field>
            <FieldLabel htmlFor={`${id}-to`}>{t("ledger.counterpartyLabel")}</FieldLabel>
            <AccountSelect
              id={`${id}-to`}
              accounts={counterpartyOptions}
              value={activeCounterpartyId}
              onChange={setCounterpartyId}
            />
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor={`${id}-description`}>{t("ledger.descriptionLabel")}</FieldLabel>
          <Input
            id={`${id}-description`}
            required
            maxLength={240}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-category`}>{t("ledger.categoryLabel")}</FieldLabel>
          <Input
            id={`${id}-category`}
            required
            maxLength={64}
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          />
        </Field>
      </FieldGroup>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <DialogClose render={<Button variant="outline" disabled={pending} />}>
          {t("records.cancel")}
        </DialogClose>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" />}
          {pending ? t("ledger.saving") : t("ledger.commitBtn")}
        </Button>
      </DialogFooter>
    </form>
  );
}
