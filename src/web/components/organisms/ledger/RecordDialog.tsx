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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useI18n } from "@/i18n";
import { type AccountView, api } from "@/lib/api";
import { type ZodForm, fv, useZodForm } from "@/lib/zod-form";
import { useState } from "react";
import { z } from "zod";
import { useAccountCreation } from "../accounts/useAccountCreation";
import { CategorySelect } from "../categories/CategorySelect";

const RECORDABLE_TYPES = ["RealExpense", "Income", "Transfer"] as const;
type RecordableType = (typeof RECORDABLE_TYPES)[number];

const recordSchema = z
  .object({
    type: z.enum(RECORDABLE_TYPES),
    accountId: fv.choice(),
    counterpartyId: z.string(),
    amount: fv.money({ allowZero: false }),
    occurredOn: fv.date(),
    category: fv.text(64),
    description: fv.text(240),
  })
  .superRefine((values, context) => {
    if (values.type !== "Transfer") return;
    if (!values.counterpartyId) {
      context.addIssue({ code: "custom", path: ["counterpartyId"], message: "validation.choose" });
    } else if (values.counterpartyId === values.accountId) {
      context.addIssue({
        code: "custom",
        path: ["counterpartyId"],
        message: "ledger.validation.counterpartySame",
      });
    }
  });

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
  form,
  name,
  placeholder,
  accounts,
  value,
  onChange,
}: {
  form: ZodForm;
  name: string;
  placeholder: string;
  accounts: AccountView[];
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const creation = useAccountCreation();
  const items = accounts.map((account) => ({ value: account.id, label: account.name }));
  return (
    <>
      <Select
        items={items}
        value={value}
        onValueChange={creation.onValueChange((next) => {
          form.edit(name);
          onChange(next);
        })}
      >
        <SelectTrigger {...form.field(name)} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
          {creation.option}
        </SelectContent>
      </Select>
      {creation.dialog}
    </>
  );
}

function RecordForm({ accounts, today, onRecorded }: Omit<RecordDialogProps, "open" | "onClose">) {
  const { t } = useI18n();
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

  const form = useZodForm(recordSchema, {
    type,
    accountId: accountId ?? "",
    counterpartyId: activeCounterpartyId ?? "",
    amount,
    occurredOn,
    category,
    description,
  });

  async function submit(values: z.output<typeof recordSchema>) {
    setPending(true);
    setError(null);
    try {
      await api.createTransaction({
        accountId: values.accountId,
        counterpartyAccountId: values.type === "Transfer" ? values.counterpartyId : undefined,
        type: values.type,
        amountCents: values.amount,
        category: values.category,
        description: values.description,
        occurredOn: values.occurredOn,
      });
      await onRecorded();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("records.requestFailed"));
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
        <Field>
          <FieldLabel id={`${form.field("type").id}-label`}>{t("ledger.typeLabel")}</FieldLabel>
          <ToggleGroup
            aria-labelledby={`${form.field("type").id}-label`}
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
          <Field data-invalid={form.invalid("amount")}>
            <FieldLabel htmlFor={form.field("amount").id}>{t("ledger.amountLabel")}</FieldLabel>
            <Input
              {...form.field("amount")}
              type="text"
              inputMode="decimal"
              required
              autoFocus
              className="tabular-nums"
              placeholder={t("ledger.amountPlaceholder")}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <FieldError id={form.errorId("amount")}>{form.error("amount")}</FieldError>
          </Field>
          <Field data-invalid={form.invalid("occurredOn")}>
            <FieldLabel htmlFor={form.field("occurredOn").id}>{t("ledger.dateLabel")}</FieldLabel>
            <Input
              {...form.field("occurredOn")}
              type="date"
              required
              max={today}
              className="tabular-nums"
              value={occurredOn}
              onChange={(event) => setOccurredOn(event.target.value)}
            />
            <FieldError id={form.errorId("occurredOn")}>{form.error("occurredOn")}</FieldError>
          </Field>
        </div>
        <Field data-invalid={form.invalid("accountId")}>
          <FieldLabel htmlFor={form.field("accountId").id}>{t("ledger.accountLabel")}</FieldLabel>
          <AccountSelect
            form={form}
            name="accountId"
            placeholder={t("ledger.accountPlaceholder")}
            accounts={accounts}
            value={accountId}
            onChange={setAccountId}
          />
          <FieldError id={form.errorId("accountId")}>{form.error("accountId")}</FieldError>
        </Field>
        {type === "Transfer" && (
          <Field data-invalid={form.invalid("counterpartyId")}>
            <FieldLabel htmlFor={form.field("counterpartyId").id}>
              {t("ledger.counterpartyLabel")}
            </FieldLabel>
            <AccountSelect
              form={form}
              name="counterpartyId"
              placeholder={t("ledger.counterpartyPlaceholder")}
              accounts={counterpartyOptions}
              value={activeCounterpartyId}
              onChange={setCounterpartyId}
            />
            <FieldError id={form.errorId("counterpartyId")}>
              {form.error("counterpartyId")}
            </FieldError>
          </Field>
        )}
        <Field data-invalid={form.invalid("description")}>
          <FieldLabel htmlFor={form.field("description").id}>
            {t("ledger.descriptionLabel")}
          </FieldLabel>
          <Input
            {...form.field("description")}
            required
            maxLength={240}
            autoComplete="off"
            placeholder={t("ledger.descriptionPlaceholder")}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
          <FieldError id={form.errorId("description")}>{form.error("description")}</FieldError>
        </Field>
        <Field data-invalid={form.invalid("category")}>
          <FieldLabel htmlFor={form.field("category").id}>{t("ledger.categoryLabel")}</FieldLabel>
          <CategorySelect
            {...form.select("category")}
            value={category}
            onChange={(next) => {
              form.edit("category");
              setCategory(next);
            }}
          />
          <FieldError id={form.errorId("category")}>{form.error("category")}</FieldError>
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
