import { SelectGroup, SelectItem, SelectSeparator } from "@/components/ui/select";
import { Plus } from "lucide-react";

export function CreateOption({ value, label }: { value: string; label: string }) {
  return (
    <>
      <SelectSeparator />
      <SelectGroup>
        <SelectItem value={value}>
          <Plus aria-hidden="true" />
          {label}
        </SelectItem>
      </SelectGroup>
    </>
  );
}
