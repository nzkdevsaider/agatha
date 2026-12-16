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
import { type CarryoverRuleView, api } from "@/lib/api";
import { type FormEvent, useId, useState } from "react";
import { useMonthNames } from "./monthNames";

type TargetHalf = "Q15" | "Q30";

const TARGET_HALVES: TargetHalf[] = ["Q15", "Q30"];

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
  const id = useId();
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

  async function submit(event: FormEvent) {
    event.preventDefault();
    const currentCents = Math.round(Number(currentNetDollars) * 100);
    const reserveCents = Math.round(Number(reserveDollars) * 100);
    if (!name.trim() || !Number.isFinite(currentCents) || !Number.isFinite(reserveCents)) {
      setError(t("rules.invalidInput"));
      return;
    }
    setPending(true);
    setError(null);
    try {
      const values = {
        name: name.trim(),
        targetMonth: Number(targetMonth) || 12,
        targetHalf,
        expectedCurrentCycleNetCents: currentCents,
        expectedNextCycleReserveCents: reserveCents,
        releaseDay: Number(releaseDay) || 30,
      };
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
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-6">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>{t("rules.nameLabel")}</FieldLabel>
          <Input
            id={`${id}-name`}
            required
            autoComplete="off"
            placeholder={t("rules.namePlaceholder")}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel id={`${id}-half`}>{t("rules.halfLabel")}</FieldLabel>
          <ToggleGroup
            aria-labelledby={`${id}-half`}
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
          <Field>
            <FieldLabel htmlFor={`${id}-month`}>{t("rules.monthLabel")}</FieldLabel>
            <Select
              items={monthItems}
              value={targetMonth}
              onValueChange={(value) => value && setTargetMonth(value)}
            >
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
          <Field>
            <FieldLabel htmlFor={`${id}-day`}>{t("rules.releaseDayLabel")}</FieldLabel>
            <Input
              id={`${id}-day`}
              type="number"
              inputMode="numeric"
              min={1}
              max={31}
              className="tabular-nums"
              value={releaseDay}
              onChange={(event) => setReleaseDay(event.target.value)}
            />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor={`${id}-net`}>{t("rules.currentNetLabel")}</FieldLabel>
          <Input
            id={`${id}-net`}
            type="number"
            inputMode="decimal"
            step="0.01"
            min={0}
            className="tabular-nums"
            value={currentNetDollars}
            onChange={(event) => setCurrentNetDollars(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-reserve`}>{t("rules.reserveLabel")}</FieldLabel>
          <Input
            id={`${id}-reserve`}
            type="number"
            inputMode="decimal"
            step="0.01"
            min={0}
            className="tabular-nums"
            value={reserveDollars}
            onChange={(event) => setReserveDollars(event.target.value)}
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
