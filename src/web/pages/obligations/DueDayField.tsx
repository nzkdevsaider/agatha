import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PayCycleHalf } from "../../../core/calendar";
import { allowedDueDays } from "../../../core/cycles";

export function dueDayForCycle(cycle: PayCycleHalf, current: string): string {
  const allowed = allowedDueDays(cycle);
  return allowed.includes(Number(current)) ? current : String(allowed[0]);
}

interface DueDayFieldProps {
  id: string;
  label: string;
  hint: string;
  cycle: PayCycleHalf;
  value: string;
  onChange: (value: string) => void;
}

export function DueDayField({ id, label, hint, cycle, value, onChange }: DueDayFieldProps) {
  const items = allowedDueDays(cycle).map((day) => ({ value: String(day), label: String(day) }));
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        items={items}
        value={dueDayForCycle(cycle, value)}
        onValueChange={(next) => next && onChange(next)}
      >
        <SelectTrigger id={id} className="w-full tabular-nums">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value} className="tabular-nums">
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <FieldDescription>{hint}</FieldDescription>
    </Field>
  );
}
