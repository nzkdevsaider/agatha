import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n";
import { type CategoryView, api } from "@/lib/api";
import { fv, useZodForm } from "@/lib/zod-form";
import { useState } from "react";
import { z } from "zod";

const categorySchema = z.object({ name: fv.text(64) });

export type CategoryDialogTarget = "create" | CategoryView;

interface CategoryDialogProps {
  target: CategoryDialogTarget | null;
  onClose: () => void;
  onSaved: (saved: CategoryView) => Promise<void>;
}

export function CategoryDialog({ target, onClose, onSaved }: CategoryDialogProps) {
  const { t } = useI18n();
  const editing = target !== null && target !== "create" ? target : null;
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t("common.close")} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {editing
              ? t("categories.editTitle", { name: editing.name })
              : t("categories.createTitle")}
          </DialogTitle>
        </DialogHeader>
        {target !== null && (
          <CategoryForm key={editing?.id ?? "create"} category={editing} onSaved={onSaved} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CategoryForm({
  category,
  onSaved,
}: {
  category: CategoryView | null;
  onSaved: (saved: CategoryView) => Promise<void>;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(category?.name ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useZodForm(categorySchema, { name });

  async function submit(values: z.output<typeof categorySchema>) {
    setPending(true);
    setError(null);
    try {
      const saved = category
        ? await api.updateCategory(category.id, values)
        : await api.createCategory(values.name);
      await onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("categories.saveFailed"));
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
      <FieldGroup>
        <Field data-invalid={form.invalid("name")}>
          <FieldLabel htmlFor={form.field("name").id}>{t("categories.field.name")}</FieldLabel>
          <Input
            {...form.field("name")}
            required
            maxLength={64}
            autoComplete="off"
            placeholder={t("categories.field.namePlaceholder")}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          {category && <FieldDescription>{t("categories.renameHint")}</FieldDescription>}
          <FieldError id={form.errorId("name")}>{form.error("name")}</FieldError>
        </Field>
      </FieldGroup>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <DialogClose render={<Button variant="outline" disabled={pending} />}>
          {t("categories.cancel")}
        </DialogClose>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" />}
          {pending
            ? t("categories.saving")
            : category
              ? t("categories.save")
              : t("categories.create")}
        </Button>
      </DialogFooter>
    </form>
  );
}
