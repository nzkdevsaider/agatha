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
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n";
import { type TransactionRowView, api } from "@/lib/api";
import { fv, useZodForm } from "@/lib/zod-form";
import { useState } from "react";
import { z } from "zod";
import { CategorySelect } from "../../molecules/CategorySelect";

const changeCategorySchema = z.object({ category: fv.choice() });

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
  const [category, setCategory] = useState(transaction.category);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useZodForm(changeCategorySchema, { category });

  async function submit(values: z.output<typeof changeCategorySchema>) {
    setPending(true);
    setError(null);
    try {
      await api.setTransactionCategory(transaction.id, values.category);
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("categories.changeFailed"));
      setPending(false);
    }
  }

  return (
    <form
      ref={form.formRef}
      noValidate
      onSubmit={form.handleSubmit(submit)}
      className="flex flex-col gap-6"
    >
      <Field data-invalid={form.invalid("category")}>
        <FieldLabel htmlFor={form.field("category").id}>{t("categories.filter")}</FieldLabel>
        <CategorySelect
          {...form.select("category")}
          value={category}
          onChange={(next) => {
            form.edit("category");
            setCategory(next);
          }}
        />
        {transaction.transferGroupId && (
          <FieldDescription>{t("categories.changeTransferNote")}</FieldDescription>
        )}
        <FieldError id={form.errorId("category")}>{form.error("category")}</FieldError>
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
