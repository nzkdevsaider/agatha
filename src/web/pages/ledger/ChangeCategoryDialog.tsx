import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n";
import { type TransactionRowView, api } from "@/lib/api";
import { type FormEvent, useId, useState } from "react";
import { CategorySelect } from "../categories/CategorySelect";

interface ChangeCategoryDialogProps {
  transaction: TransactionRowView | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function ChangeCategoryDialog({ transaction, onClose, onSaved }: ChangeCategoryDialogProps) {
  const { t } = useI18n();
  return (
    <Dialog open={transaction !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t("common.close")} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("categories.changeTitle")}</DialogTitle>
          {transaction && (
            <DialogDescription>
              {t("categories.changeBody", { description: transaction.description })}
            </DialogDescription>
          )}
        </DialogHeader>
        {transaction && (
          <ChangeCategoryForm key={transaction.id} transaction={transaction} onSaved={onSaved} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ChangeCategoryForm({
  transaction,
  onSaved,
}: {
  transaction: TransactionRowView;
  onSaved: () => Promise<void>;
}) {
  const { t } = useI18n();
  const id = useId();
  const [category, setCategory] = useState(transaction.category);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api.setTransactionCategory(transaction.id, category);
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("categories.changeFailed"));
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-6">
      <Field>
        <FieldLabel htmlFor={`${id}-category`}>{t("categories.filter")}</FieldLabel>
        <CategorySelect id={`${id}-category`} value={category} onChange={setCategory} />
        {transaction.transferGroupId && (
          <FieldDescription>{t("categories.changeTransferNote")}</FieldDescription>
        )}
      </Field>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <DialogClose render={<Button variant="outline" disabled={pending} />}>
          {t("categories.cancel")}
        </DialogClose>
        <Button type="submit" disabled={pending || category === transaction.category}>
          {pending && <Spinner data-icon="inline-start" />}
          {pending ? t("categories.saving") : t("categories.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
