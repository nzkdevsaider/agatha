import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useI18n } from "@/i18n";
import { type CategoryView, api } from "@/lib/api";
import { useEffect, useState } from "react";

export function useCategories() {
  const [categories, setCategories] = useState<CategoryView[]>([]);
  useEffect(() => {
    let cancelled = false;
    api
      .getCategories()
      .then(({ items }) => !cancelled && setCategories(items))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return categories;
}

export function CategorySelect({
  id,
  value,
  onChange,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedby,
  onBlur,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  onBlur?: () => void;
}) {
  const { t } = useI18n();
  const categories = useCategories();
  const names = categories.filter((category) => category.isActive).map((category) => category.name);
  const match = names.find((name) => name.toLowerCase() === value.toLowerCase());
  const selected = match ?? value;
  const items = (match || value === "" ? names : [value, ...names]).map((name) => ({
    value: name,
    label: name,
  }));
  return (
    <Select items={items} value={selected || null} onValueChange={(next) => next && onChange(next)}>
      <SelectTrigger
        id={id}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedby}
        onBlur={onBlur}
        className="w-full"
      >
        <SelectValue placeholder={t("categories.select.placeholder")} />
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
