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
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n";
import { type CategoryView, api } from "@/lib/api";
import { type FormEvent, useId, useState } from "react";

export type CategoryDialogTarget = "create" | CategoryView;

interface CategoryDialogProps {
  target: CategoryDialogTarget | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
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
  onSaved: () => Promise<void>;
}) {
  const { t } = useI18n();
  const id = useId();
  const [name, setName] = useState(category?.name ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      if (category) {
        await api.updateCategory(category.id, { name: name.trim() });
      } else {
        await api.createCategory(name.trim());
      }
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("categories.saveFailed"));
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-6">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>{t("categories.field.name")}</FieldLabel>
          <Input
            id={`${id}-name`}
            required
            maxLength={64}
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          {category && <FieldDescription>{t("categories.renameHint")}</FieldDescription>}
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
        <Button type="submit" disabled={pending || name.trim() === ""}>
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
