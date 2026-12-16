import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { useI18n } from "@/i18n";
import { type BankView, api } from "@/lib/api";
import { useId, useState } from "react";

const LEAVE_WITHOUT_BANK = "__none__";

interface DeleteBankDialogProps {
  bank: BankView | null;
  banks: BankView[];
  onClose: () => void;
  onDeleted: () => Promise<void> | void;
}

export function DeleteBankDialog({ bank, banks, onClose, onDeleted }: DeleteBankDialogProps) {
  const { t, tc } = useI18n();
  const id = useId();
  const [target, setTarget] = useState(LEAVE_WITHOUT_BANK);
  const [deleting, setDeleting] = useState(false);

  const others = banks.filter((candidate) => candidate.id !== bank?.id && candidate.isActive);
  const items = [
    { value: LEAVE_WITHOUT_BANK, label: t("banks.delete.leaveWithoutBank") },
    ...others.map((candidate) => ({ value: candidate.id, label: candidate.name })),
  ];
  const targetName = others.find((candidate) => candidate.id === target)?.name;
  const inUse = (bank?.usageCount ?? 0) > 0;

  const confirm = async () => {
    if (!bank) return;
    setDeleting(true);
    try {
      await api.deleteBank(bank.id, target === LEAVE_WITHOUT_BANK ? undefined : target);
      toast.add({ title: t("banks.delete.done", { name: bank.name }), type: "success" });
      await onDeleted();
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : t("banks.delete.failed"),
        type: "error",
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AlertDialog open={bank !== null} onOpenChange={(open) => !open && !deleting && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("banks.delete.title", { name: bank?.name ?? "" })}</AlertDialogTitle>
          <AlertDialogDescription>
            {inUse
              ? t("banks.delete.usage", {
                  accounts: tc("banks.delete.accounts", bank?.accountCount ?? 0),
                  cards: tc("banks.delete.cards", bank?.cardCount ?? 0),
                })
              : t("banks.delete.unused")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {inUse && (
          <Field>
            <FieldLabel htmlFor={id}>{t("banks.delete.migrateTo")}</FieldLabel>
            <Select items={items} value={target} onValueChange={(next) => next && setTarget(next)}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue placeholder={t("banks.delete.migratePlaceholder")} />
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
            <FieldDescription>
              {targetName
                ? t("banks.delete.effectMigrate", { name: targetName })
                : t("banks.delete.effectClear")}
            </FieldDescription>
          </Field>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>{t("banks.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={deleting}
            onClick={() => void confirm()}
          >
            {t("banks.delete.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
