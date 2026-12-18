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
import { type CarryoverRuleView, api } from "@/lib/api";
import { fv, useZodForm } from "@/lib/zod-form";
import { useState } from "react";
import { z } from "zod";
import { useMonthNames } from "./monthNames";

type TargetHalf = "Q15" | "Q30";

const TARGET_HALVES: TargetHalf[] = ["Q15", "Q30"];

const ruleSchema = z.object({
  name: fv.text(120),
  targetMonth: fv.integer(1, 12),
  targetHalf: z.enum(["Q15", "Q30"]),
  expectedCurrentCycleNetCents: fv.money(),
  expectedNextCycleReserveCents: fv.money(),
  releaseDay: fv.integer(1, 31),
});

interface RuleDialogProps {
  open: boolean;
  rule: CarryoverRuleView | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

const toDollars = (cents: number) => (cents / 100).toFixed(2);

export function RuleDialog({ open, rule, onClose, onSaved }: RuleDialogProps) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent
        closeLabel={t("common.close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{rule ? t("rules.editTitle") : t("rules.addBtn")}</DialogTitle>
        </DialogHeader>
        {open && <RuleForm rule={rule} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

function RuleForm({
  rule,
  onSaved,
}: {
  rule: CarryoverRuleView | null;
  onSaved: () => Promise<void>;
}) {
  const { t } = useI18n();
  const monthNames = useMonthNames();
  const monthItems = monthNames.map((label, index) => ({ value: String(index + 1), label }));
  const [name, setName] = useState(rule?.name ?? "");
  const [targetMonth, setTargetMonth] = useState(String(rule?.targetMonth ?? 12));
  const [targetHalf, setTargetHalf] = useState<TargetHalf>(rule?.targetHalf ?? "Q15");
  const [currentNetDollars, setCurrentNetDollars] = useState(
    rule ? toDollars(rule.expectedCurrentCycleNetCents) : "534.00",
  );
  const [reserveDollars, setReserveDollars] = useState(
    rule ? toDollars(rule.expectedNextCycleReserveCents) : "534.00",
  );
  const [releaseDay, setReleaseDay] = useState(String(rule?.releaseDay ?? 30));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const form = useZodForm(ruleSchema, {
    name,
    targetHalf,
    targetMonth,
    releaseDay,
    expectedCurrentCycleNetCents: currentNetDollars,
    expectedNextCycleReserveCents: reserveDollars,
  });

  async function submit(values: z.output<typeof ruleSchema>) {
    setPending(true);
    setError(null);
    try {
      if (rule) {
        const changes = Object.fromEntries(
          Object.entries(values).filter(
            ([key, value]) => value !== rule[key as keyof typeof values],
          ),
        );
        if (Object.keys(changes).length > 0) await api.updateCarryoverRule(rule.id, changes);
      } else {
        await api.createCarryoverRule({ ...values, isActive: true });
      }
      await onSaved();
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
        <Field data-invalid={form.invalid("name")}>
          <FieldLabel htmlFor={form.field("name").id}>{t("rules.nameLabel")}</FieldLabel>
          <Input
            {...form.field("name")}
            required
            maxLength={120}
            autoComplete="off"
            placeholder={t("rules.namePlaceholder")}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <FieldError id={form.errorId("name")}>{form.error("name")}</FieldError>
        </Field>
        <Field>
          <FieldLabel id={`${form.field("targetHalf").id}-label`}>
            {t("rules.halfLabel")}
          </FieldLabel>
          <ToggleGroup
            aria-labelledby={`${form.field("targetHalf").id}-label`}
            variant="outline"
            value={[targetHalf]}
            onValueChange={(values) => {
              const next = TARGET_HALVES.find(
                (value) => values.includes(value) && value !== targetHalf,
              );
              if (next) setTargetHalf(next);
            }}
          >
            {TARGET_HALVES.map((value) => (
              <ToggleGroupItem key={value} value={value}>
                {value}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field data-invalid={form.invalid("targetMonth")}>
            <FieldLabel htmlFor={form.field("targetMonth").id}>{t("rules.monthLabel")}</FieldLabel>
            <Select
              items={monthItems}
              value={targetMonth}
              onValueChange={(value) => {
                if (!value) return;
                form.edit("targetMonth");
                setTargetMonth(value);
              }}
            >
              <SelectTrigger {...form.field("targetMonth")} className="w-full">
                <SelectValue placeholder={t("rules.monthPlaceholder")} />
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
            <FieldError id={form.errorId("targetMonth")}>{form.error("targetMonth")}</FieldError>
          </Field>
          <Field data-invalid={form.invalid("releaseDay")}>
            <FieldLabel htmlFor={form.field("releaseDay").id}>
              {t("rules.releaseDayLabel")}
            </FieldLabel>
            <Input
              {...form.field("releaseDay")}
              type="text"
              inputMode="numeric"
              className="tabular-nums"
              placeholder={t("rules.releaseDayPlaceholder")}
              value={releaseDay}
              onChange={(event) => setReleaseDay(event.target.value)}
            />
            <FieldError id={form.errorId("releaseDay")}>{form.error("releaseDay")}</FieldError>
          </Field>
        </div>
        <Field data-invalid={form.invalid("expectedCurrentCycleNetCents")}>
          <FieldLabel htmlFor={form.field("expectedCurrentCycleNetCents").id}>
            {t("rules.currentNetLabel")}
          </FieldLabel>
          <Input
            {...form.field("expectedCurrentCycleNetCents")}
            type="text"
            inputMode="decimal"
            className="tabular-nums"
            placeholder={t("rules.currentNetPlaceholder")}
            value={currentNetDollars}
            onChange={(event) => setCurrentNetDollars(event.target.value)}
          />
          <FieldError id={form.errorId("expectedCurrentCycleNetCents")}>
            {form.error("expectedCurrentCycleNetCents")}
          </FieldError>
        </Field>
        <Field data-invalid={form.invalid("expectedNextCycleReserveCents")}>
          <FieldLabel htmlFor={form.field("expectedNextCycleReserveCents").id}>
            {t("rules.reserveLabel")}
          </FieldLabel>
          <Input
            {...form.field("expectedNextCycleReserveCents")}
            type="text"
            inputMode="decimal"
            className="tabular-nums"
            placeholder={t("rules.reservePlaceholder")}
            value={reserveDollars}
            onChange={(event) => setReserveDollars(event.target.value)}
          />
          <FieldError id={form.errorId("expectedNextCycleReserveCents")}>
            {form.error("expectedNextCycleReserveCents")}
          </FieldError>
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
          {rule
            ? pending
              ? t("rules.saving")
              : t("rules.saveBtn")
            : pending
              ? t("rules.adding")
              : t("rules.addBtn")}
        </Button>
      </DialogFooter>
    </form>
  );
}
