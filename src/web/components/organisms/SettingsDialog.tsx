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
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { type Locale, translate, useI18n } from "@/i18n";
import type { TranslationKey } from "@/i18n/en";
import { type SettingItemView, type SettingValue, api } from "@/lib/api";
import { type ZodForm, fv, useZodForm } from "@/lib/zod-form";
import { useEffect, useId, useMemo, useState } from "react";
import { z } from "zod";

const LOCALE_KEY = "general.locale";
const PRIVATE_MODE_KEY = "general.privateMode";

function groupByModule(items: SettingItemView[]): Map<string, SettingItemView[]> {
  const groups = new Map<string, SettingItemView[]>();
  for (const item of items) {
    groups.set(item.module, [...(groups.get(item.module) ?? []), item]);
  }
  return groups;
}

function settingsSchema(items: SettingItemView[]) {
  return z.object(
    Object.fromEntries(
      items.map((item) => [
        item.key,
        item.type === "number"
          ? fv.integer(item.min, item.max)
          : item.type === "text"
            ? fv.optionalText(item.maxLength ?? 200)
            : z.union([z.string(), z.boolean()]),
      ]),
    ),
  );
}

function formValue(item: SettingItemView, value: SettingValue): string | boolean {
  return typeof value === "number" ? String(value) : value;
}

interface SettingFieldProps {
  item: SettingItemView;
  value: string | boolean;
  form: ZodForm;
  onChange: (value: string | boolean) => void;
}

function SettingField({ item, value, form, onChange }: SettingFieldProps) {
  const { t } = useI18n();
  const id = useId();
  const label = t(`settings.item.${item.key}` as TranslationKey);

  switch (item.type) {
    case "switch":
      return (
        <Field orientation="horizontal">
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          <Switch id={id} checked={value === true} onCheckedChange={onChange} />
        </Field>
      );
    case "text":
      return (
        <Field data-invalid={form.invalid(item.key)}>
          <FieldLabel htmlFor={form.field(item.key).id}>{label}</FieldLabel>
          <Input
            {...form.field(item.key)}
            value={String(value)}
            maxLength={item.maxLength}
            placeholder={t("settings.placeholder", { example: item.default })}
            onChange={(event) => onChange(event.target.value)}
          />
          <FieldError id={form.errorId(item.key)}>{form.error(item.key)}</FieldError>
        </Field>
      );
    case "number":
      return (
        <Field data-invalid={form.invalid(item.key)}>
          <FieldLabel htmlFor={form.field(item.key).id}>{label}</FieldLabel>
          <Input
            {...form.field(item.key)}
            type="text"
            inputMode="numeric"
            className="tabular-nums"
            placeholder={t("settings.placeholder", { example: item.default })}
            value={String(value)}
            onChange={(event) => onChange(event.target.value)}
          />
          <FieldError id={form.errorId(item.key)}>{form.error(item.key)}</FieldError>
        </Field>
      );
    case "select": {
      const options = item.options.map((option) => ({
        value: option,
        label: t(`settings.option.${item.key}.${option}` as TranslationKey),
      }));
      return (
        <Field>
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          <Select
            items={options}
            value={String(value)}
            onValueChange={(next) => next !== null && onChange(next)}
          >
            <SelectTrigger id={id} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {options.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      );
    }
  }
}

const FOCUSABLE_CONTROL = "input, button, textarea, [role=combobox], [role=switch]";

export function SettingsDialog({
  open,
  focusKey = null,
  onClose,
}: {
  open: boolean;
  focusKey?: string | null;
  onClose: () => void;
}) {
  const { t, locale: activeLocale, setLocale, setPrivateMode } = useI18n();
  const [items, setItems] = useState<SettingItemView[] | null>(null);
  const [edits, setEdits] = useState<Record<string, string | boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setItems(null);
    setEdits({});
    setError(null);
    api
      .getSettings()
      .then(({ items: loaded }) => setItems(loaded))
      .catch((err) => setError(err instanceof Error ? err.message : t("records.requestFailed")));
  }, [open, t]);

  useEffect(() => {
    if (!items || !focusKey) return;
    const frame = requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(`[data-setting-key="${focusKey}"]`)
        ?.querySelector<HTMLElement>(FOCUSABLE_CONTROL)
        ?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [items, focusKey]);

  const currentValue = (item: SettingItemView) => edits[item.key] ?? formValue(item, item.value);
  const changed = (items ?? []).filter(
    (item) => item.key in edits && edits[item.key] !== formValue(item, item.value),
  );
  const schema = useMemo(() => settingsSchema(items ?? []), [items]);
  const form = useZodForm(
    schema,
    Object.fromEntries((items ?? []).map((item) => [item.key, currentValue(item)])),
  );

  async function save(values: Record<string, SettingValue>) {
    setSaving(true);
    setError(null);
    try {
      for (const item of changed) {
        await api.updateSetting(item.key, values[item.key] as SettingValue);
      }
      const localeChange = changed.find((item) => item.key === LOCALE_KEY);
      const nextLocale = localeChange ? (values[LOCALE_KEY] as Locale) : activeLocale;
      setLocale(nextLocale);
      if (changed.some((item) => item.key === PRIVATE_MODE_KEY)) {
        setPrivateMode(values[PRIVATE_MODE_KEY] === true);
      }
      toast.add({ title: translate(nextLocale, "settings.saved"), type: "success" });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("records.requestFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent
        closeLabel={t("common.close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{t("settings.title")}</DialogTitle>
          <DialogDescription>{t("settings.description")}</DialogDescription>
        </DialogHeader>
        {items === null && !error && (
          <p className="flex items-center gap-2 text-muted-foreground text-sm">
            <Spinner aria-hidden="true" />
            {t("settings.loading")}
          </p>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <form
          ref={form.formRef}
          noValidate
          onSubmit={form.handleSubmit(save)}
          className="flex flex-col gap-6"
        >
          {items && (
            <FieldGroup>
              {[...groupByModule(items)].map(([module, moduleItems]) => (
                <FieldSet key={module}>
                  <FieldLegend>{t(`settings.module.${module}` as TranslationKey)}</FieldLegend>
                  <FieldGroup>
                    {moduleItems.map((item) => (
                      <div key={item.key} data-setting-key={item.key} className="contents">
                        <SettingField
                          item={item}
                          value={currentValue(item)}
                          form={form}
                          onChange={(value) =>
                            setEdits((previous) => ({ ...previous, [item.key]: value }))
                          }
                        />
                      </div>
                    ))}
                  </FieldGroup>
                </FieldSet>
              ))}
            </FieldGroup>
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>{t("common.close")}</DialogClose>
            <Button type="submit" disabled={changed.length === 0 || saving}>
              {saving && <Spinner data-icon="inline-start" aria-hidden="true" />}
              {t("settings.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
