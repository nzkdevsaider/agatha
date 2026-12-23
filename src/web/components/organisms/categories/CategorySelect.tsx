import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCategories } from "@/hooks/use-categories";
import { useCreation } from "@/hooks/use-creation";
import { useI18n } from "@/i18n";
import type { CategoryView } from "@/lib/api";
import { useState } from "react";
import { CreateOption } from "../../molecules/CreateOption";
import { CategoryDialog } from "./CategoryDialog";

const CREATE_CATEGORY = "__create:category__";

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
  const [added, setAdded] = useState<string[]>([]);
  const creation = useCreation<CategoryView>(CREATE_CATEGORY);
  const names = [
    ...new Set([
      ...categories.filter((category) => category.isActive).map((category) => category.name),
      ...added,
    ]),
  ];
  const match = names.find((name) => name.toLowerCase() === value.toLowerCase());
  const selected = match ?? value;
  const items = (match || value === "" ? names : [value, ...names]).map((name) => ({
    value: name,
    label: name,
  }));
  return (
    <>
      <Select
        items={items}
        value={selected || null}
        onValueChange={creation.handler(
          (next) => next && onChange(next),
          (category) => {
            setAdded((current) => [...current, category.name]);
            onChange(category.name);
          },
        )}
      >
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
          <CreateOption value={CREATE_CATEGORY} label={t("categories.createOption")} />
        </SelectContent>
      </Select>
      <CategoryDialog
        target={creation.open ? "create" : null}
        onClose={creation.close}
        onSaved={creation.saved}
      />
    </>
  );
}
