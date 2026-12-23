import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useBanks } from "@/hooks/use-banks";
import { useCreation } from "@/hooks/use-creation";
import { useI18n } from "@/i18n";
import type { BankView } from "@/lib/api";
import { useState } from "react";
import { CreateOption } from "../../molecules/CreateOption";
import { BankDialog } from "./BankDialog";

const NONE = "__none__";
const CREATE_BANK = "__create:bank__";

export function BankSelect({
  id,
  value,
  onChange,
  optional = false,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedby,
  onBlur,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  optional?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  onBlur?: () => void;
}) {
  const { t } = useI18n();
  const banks = useBanks();
  const [added, setAdded] = useState<string[]>([]);
  const creation = useCreation<BankView>(CREATE_BANK);
  const names = [
    ...new Set([
      ...(banks ?? []).filter((bank) => bank.isActive).map((bank) => bank.name),
      ...added,
    ]),
  ];
  const match = names.find((name) => name.toLowerCase() === value.trim().toLowerCase());
  const selected = match ?? value;
  const bankItems = (match || value === "" ? names : [value, ...names]).map((name) => ({
    value: name,
    label: name,
  }));
  const items = optional
    ? [{ value: NONE, label: t("banks.select.none") }, ...bankItems]
    : bankItems;
  return (
    <>
      <Select
        items={items}
        value={selected || (optional ? NONE : null)}
        onValueChange={creation.handler(
          (next) => next && onChange(next === NONE ? "" : next),
          (bank) => {
            setAdded((current) => [...current, bank.name]);
            onChange(bank.name);
          },
        )}
      >
        <SelectTrigger
          id={id}
          className="w-full"
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedby}
          onBlur={onBlur}
        >
          <SelectValue placeholder={t("banks.select.placeholder")} />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
          <CreateOption value={CREATE_BANK} label={t("banks.createOption")} />
        </SelectContent>
      </Select>
      <BankDialog
        target={creation.open ? "create" : null}
        onClose={creation.close}
        onSaved={creation.saved}
      />
    </>
  );
}
