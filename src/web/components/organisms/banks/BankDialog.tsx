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
import { type BankView, api } from "@/lib/api";
import { fv, useZodForm } from "@/lib/zod-form";
import { type ReactNode, useState } from "react";
import { z } from "zod";

const bankSchema = z.object({ name: fv.text(80) });

export type BankDialogTarget = "create" | BankView;

interface BankDialogProps {
  target: BankDialogTarget | null;
  onClose: () => void;
  onSaved: (saved: BankView) => Promise<void>;
}

export function BankDialog({ target, onClose, onSaved }: BankDialogProps) {
  const { t } = useI18n();
  const editing = target !== null && target !== "create" ? target : null;
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t("common.close")} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {editing ? t("banks.editTitle", { name: editing.name }) : t("banks.createTitle")}
          </DialogTitle>
        </DialogHeader>
        {target !== null && (
          <BankForm key={editing?.id ?? "create"} bank={editing} onSaved={onSaved} />
        )}
      </DialogContent>
    </Dialog>
  );
}

export function BankForm({
  bank,
  onSaved,
  initialName = "",
  secondary,
}: {
  bank: BankView | null;
  onSaved: (saved: BankView) => Promise<void>;
  initialName?: string;
  secondary?: ReactNode;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(bank?.name ?? initialName);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useZodForm(bankSchema, { name });

  async function submit(values: z.output<typeof bankSchema>) {
    setPending(true);
    setError(null);
    try {
      const saved = bank
        ? await api.updateBank(bank.id, { name: values.name })
        : await api.createBank(values.name);
      await onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("banks.saveFailed"));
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
          <FieldLabel htmlFor={form.field("name").id}>{t("banks.field.name")}</FieldLabel>
          <Input
            {...form.field("name")}
            required
            maxLength={80}
            autoComplete="off"
            placeholder={t("banks.field.namePlaceholder")}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          {bank && <FieldDescription>{t("banks.renameHint")}</FieldDescription>}
          <FieldError id={form.errorId("name")}>{form.error("name")}</FieldError>
        </Field>
      </FieldGroup>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        {secondary ?? (
          <DialogClose render={<Button variant="outline" disabled={pending} />}>
            {t("banks.cancel")}
          </DialogClose>
        )}
        <Button type="submit" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" />}
          {pending ? t("banks.saving") : bank ? t("banks.save") : t("banks.create")}
        </Button>
      </DialogFooter>
    </form>
  );
}
