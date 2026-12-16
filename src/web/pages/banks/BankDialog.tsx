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
import { type BankView, api } from "@/lib/api";
import { type FormEvent, useId, useState } from "react";

export type BankDialogTarget = "create" | BankView;

interface BankDialogProps {
  target: BankDialogTarget | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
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

function BankForm({
  bank,
  onSaved,
}: {
  bank: BankView | null;
  onSaved: () => Promise<void>;
}) {
  const { t } = useI18n();
  const id = useId();
  const [name, setName] = useState(bank?.name ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      if (bank) {
        await api.updateBank(bank.id, { name: name.trim() });
      } else {
        await api.createBank(name.trim());
      }
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("banks.saveFailed"));
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-6">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>{t("banks.field.name")}</FieldLabel>
          <Input
            id={`${id}-name`}
            required
            maxLength={80}
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          {bank && <FieldDescription>{t("banks.renameHint")}</FieldDescription>}
        </Field>
      </FieldGroup>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <DialogClose render={<Button variant="outline" disabled={pending} />}>
          {t("banks.cancel")}
        </DialogClose>
        <Button type="submit" disabled={pending || name.trim() === ""}>
          {pending && <Spinner data-icon="inline-start" />}
          {pending ? t("banks.saving") : bank ? t("banks.save") : t("banks.create")}
        </Button>
      </DialogFooter>
    </form>
  );
}
