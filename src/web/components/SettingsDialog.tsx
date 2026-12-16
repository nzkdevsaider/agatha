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
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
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
import { useEffect, useId, useState } from "react";

const LOCALE_KEY = "general.locale";

function groupByModule(items: SettingItemView[]): Map<string, SettingItemView[]> {
  const groups = new Map<string, SettingItemView[]>();
  for (const item of items) {
    groups.set(item.module, [...(groups.get(item.module) ?? []), item]);
  }
  return groups;
}

function isValid(item: SettingItemView, value: SettingValue): boolean {
  if (item.type !== "number") return true;
  return (
    typeof value === "number" && Number.isInteger(value) && value >= item.min && value <= item.max
  );
}

interface SettingFieldProps {
  item: SettingItemView;
  value: SettingValue;
  onChange: (value: SettingValue) => void;
}

function SettingField({ item, value, onChange }: SettingFieldProps) {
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
        <Field>
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          <Input
            id={id}
            value={String(value)}
            maxLength={item.maxLength}
            onChange={(event) => onChange(event.target.value)}
          />
        </Field>
      );
    case "number":
      return (
        <Field>
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          <Input
            id={id}
            type="number"
            inputMode="numeric"
            min={item.min}
            max={item.max}
            className="tabular-nums"
            aria-invalid={!isValid(item, value)}
            value={typeof value === "number" && !Number.isNaN(value) ? value : ""}
            onChange={(event) => onChange(event.target.valueAsNumber)}
          />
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

export function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, locale: activeLocale, setLocale } = useI18n();
  const [items, setItems] = useState<SettingItemView[] | null>(null);
  const [edits, setEdits] = useState<Record<string, SettingValue>>({});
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

  const currentValue = (item: SettingItemView) => edits[item.key] ?? item.value;
  const changed = (items ?? []).filter(
    (item) => item.key in edits && edits[item.key] !== item.value,
  );
  const canSave = changed.length > 0 && changed.every((item) => isValid(item, currentValue(item)));

  async function save() {
    setSaving(true);
    setError(null);
    try {
      for (const item of changed) {
        await api.updateSetting(item.key, currentValue(item));
      }
      const localeChange = changed.find((item) => item.key === LOCALE_KEY);
      const nextLocale = localeChange ? (currentValue(localeChange) as Locale) : activeLocale;
      setLocale(nextLocale);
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
        {items && (
          <FieldGroup>
            {[...groupByModule(items)].map(([module, moduleItems]) => (
              <FieldSet key={module}>
                <FieldLegend>{t(`settings.module.${module}` as TranslationKey)}</FieldLegend>
                <FieldGroup>
                  {moduleItems.map((item) => (
                    <SettingField
                      key={item.key}
                      item={item}
                      value={currentValue(item)}
                      onChange={(value) =>
                        setEdits((previous) => ({ ...previous, [item.key]: value }))
                      }
                    />
                  ))}
                </FieldGroup>
              </FieldSet>
            ))}
          </FieldGroup>
        )}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>{t("common.close")}</DialogClose>
          <Button disabled={!canSave || saving} onClick={() => void save()}>
            {saving && <Spinner data-icon="inline-start" aria-hidden="true" />}
            {t("settings.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
