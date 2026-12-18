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
import { useI18n } from "@/i18n";
import { fv, useZodForm } from "@/lib/zod-form";
import { useState } from "react";
import { z } from "zod";
import { type DashboardWidget, WIDGET_TITLE_MAX_LENGTH } from "../../../../core/dashboard";

const requiredTitleSchema = z.object({ title: fv.text(WIDGET_TITLE_MAX_LENGTH) });
const optionalTitleSchema = z.object({ title: z.string().trim().max(WIDGET_TITLE_MAX_LENGTH) });

export function RenameWidgetDialog({
  target,
  onClose,
  onRename,
}: {
  target: { widget: DashboardWidget; title: string } | null;
  onClose: () => void;
  onRename: (widget: DashboardWidget, title: string) => void;
}) {
  const { t } = useI18n();
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t("common.close")} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("dashboard.renameWidget", { title: target?.title ?? "" })}</DialogTitle>
        </DialogHeader>
        {target && (
          <RenameForm
            key={target.widget.id}
            widget={target.widget}
            currentTitle={target.title}
            onRename={(title) => onRename(target.widget, title)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function RenameForm({
  widget,
  currentTitle,
  onRename,
}: {
  widget: DashboardWidget;
  currentTitle: string;
  onRename: (title: string) => void;
}) {
  const { t } = useI18n();
  const titleRequired = widget.kind === "custom";
  const [title, setTitle] = useState(currentTitle);
  const form = useZodForm(titleRequired ? requiredTitleSchema : optionalTitleSchema, { title });

  return (
    <form
      ref={form.formRef}
      noValidate
      onSubmit={form.handleSubmit((values) => onRename(values.title))}
      className="flex flex-col gap-6"
    >
      <FieldGroup>
        <Field data-invalid={form.invalid("title")}>
          <FieldLabel htmlFor={form.field("title").id}>{t("dashboard.renameField")}</FieldLabel>
          <Input
            {...form.field("title")}
            required={titleRequired}
            maxLength={WIDGET_TITLE_MAX_LENGTH}
            autoComplete="off"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          {!titleRequired && <FieldDescription>{t("dashboard.renameHint")}</FieldDescription>}
          <FieldError id={form.errorId("title")}>{form.error("title")}</FieldError>
        </Field>
      </FieldGroup>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>
          {t("dashboard.renameCancel")}
        </DialogClose>
        <Button type="submit">{t("dashboard.renameSave")}</Button>
      </DialogFooter>
    </form>
  );
}
