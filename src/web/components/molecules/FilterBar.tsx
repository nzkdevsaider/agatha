import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useI18n } from "@/i18n";
import { ListFilter, X } from "lucide-react";
import type { ReactNode } from "react";

interface FilterBarProps {
  search: {
    label: string;
    placeholder: string;
    value: string;
    onChange: (value: string) => void;
  };
  activeCount: number;
  onClear: () => void;
  children: ReactNode;
}

export function FilterBar({ search, activeCount, onClear, children }: FilterBarProps) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        type="search"
        autoComplete="off"
        className="min-w-40 flex-1 sm:max-w-sm"
        aria-label={search.label}
        placeholder={search.placeholder}
        value={search.value}
        onChange={(event) => search.onChange(event.target.value)}
      />
      <Popover>
        <PopoverTrigger render={<Button variant="outline" />}>
          <ListFilter data-icon="inline-start" aria-hidden="true" />
          {t("filters.button")}
          {activeCount > 0 && <Badge className="tabular-nums">{activeCount}</Badge>}
        </PopoverTrigger>
        <PopoverContent align="start" className="max-h-(--available-height) gap-4 overflow-y-auto">
          {children}
        </PopoverContent>
      </Popover>
      {activeCount > 0 && (
        <Button variant="ghost" onClick={onClear}>
          <X data-icon="inline-start" aria-hidden="true" />
          {t("filters.clear")}
        </Button>
      )}
    </div>
  );
}
