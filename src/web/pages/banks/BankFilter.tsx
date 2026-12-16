import { useI18n } from "@/i18n";
import { FilterSelect } from "../ledger/FilterSelect";
import { useBanks } from "./BankSelect";

export const NO_BANK_FILTER = "__none__";

export function matchesBankFilter(bank: string | null, filter: string | null) {
  if (filter === null) return true;
  const name = bank?.trim() ?? "";
  if (filter === NO_BANK_FILTER) return name === "";
  return name.toLowerCase() === filter.toLowerCase();
}

export function BankFilter({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const { t } = useI18n();
  const banks = useBanks();
  const items = [
    { value: null, label: t("banks.filter.all") },
    ...(banks ?? []).map((bank) => ({ value: bank.name, label: bank.name })),
    { value: NO_BANK_FILTER, label: t("banks.filter.none") },
  ];
  return (
    <FilterSelect
      id={id}
      label={t("banks.filter.label")}
      value={value}
      onChange={onChange}
      items={items}
    />
  );
}
