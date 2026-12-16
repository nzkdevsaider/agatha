import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useI18n } from "@/i18n";
import { type BankView, api } from "@/lib/api";
import { useEffect, useState } from "react";

const NONE = "__none__";

export function useBanks() {
  const [banks, setBanks] = useState<BankView[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    api
      .getBanks()
      .then(({ items }) => !cancelled && setBanks(items))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return banks;
}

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
  const names = (banks ?? []).filter((bank) => bank.isActive).map((bank) => bank.name);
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
        onValueChange={(next) => next && onChange(next === NONE ? "" : next)}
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
        </SelectContent>
      </Select>
      {banks !== null && names.length === 0 && value === "" && (
        <p className="text-muted-foreground text-sm">
          {t("banks.select.empty")} <a href="#/banks">{t("banks.select.manage")}</a>
        </p>
      )}
    </>
  );
}
