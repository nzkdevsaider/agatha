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
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarInput,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { type Locale, translate, useI18n } from "@/i18n";
import type { TranslationKey } from "@/i18n/en";
import { type SettingItemView, type SettingValue, api } from "@/lib/api";
import { useCatalogRefresh } from "@/lib/catalog-events";
import { currencyLabel } from "@/lib/currency-label";
import { matchesSearch } from "@/lib/search";
import { applyTheme } from "@/lib/theme";
import { type ZodForm, fv, useZodForm } from "@/lib/zod-form";
import { type FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { CURRENCY_KEY } from "../../../core/currency";
import { isTheme } from "../../../core/themes";
import { WipeDatabaseDrawer } from "./WipeDatabaseDrawer";

const LOCALE_KEY = "general.locale";
const PRIVATE_MODE_KEY = "general.privateMode";
const THEME_KEY = "general.theme";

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

function useOptionLabel() {
  const { t, locale } = useI18n();
  return (key: string, option: string) =>
    key === CURRENCY_KEY
      ? currencyLabel(option, locale)
      : t(`settings.option.${key}.${option}` as TranslationKey);
}

function SettingField({ item, value, form, onChange }: SettingFieldProps) {
  const { t } = useI18n();
  const optionLabel = useOptionLabel();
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
        label: optionLabel(item.key, option),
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
const FIRST_SECTION = "settings";
const DATA_SECTION = "data";

export function SettingsDialog({
  open,
  focusKey = null,
  onClose,
  onWiped,
}: {
  open: boolean;
  focusKey?: string | null;
  onClose: () => void;
  onWiped?: () => void;
}) {
  const { t, locale: activeLocale, setLocale, setPrivateMode, setCurrency } = useI18n();
  const optionLabel = useOptionLabel();
  const formId = useId();
  const [items, setItems] = useState<SettingItemView[] | null>(null);
  const [edits, setEdits] = useState<Record<string, string | boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState(FIRST_SECTION);
  const [query, setQuery] = useState("");

  const focusedKey = useRef<string | null>(null);

  useCatalogRefresh(
    useCallback(() => {
      if (!open) return;
      api
        .getSettings()
        .then(({ items: loaded }) => setItems(loaded))
        .catch(() => undefined);
    }, [open]),
  );

  useEffect(() => {
    if (!open) return;
    focusedKey.current = null;
    setItems(null);
    setEdits({});
    setError(null);
    setSection(FIRST_SECTION);
    setQuery("");
    api
      .getSettings()
      .then(({ items: loaded }) => setItems(loaded))
      .catch((err) => setError(err instanceof Error ? err.message : t("records.requestFailed")));
  }, [open, t]);

  useEffect(() => {
    const target = items?.find((item) => item.key === focusKey);
    if (!target || focusedKey.current === target.key) return;
    setSection(target.module);
    setQuery("");
    const frame = requestAnimationFrame(() => {
      focusedKey.current = target.key;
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
      if (changed.some((item) => item.key === CURRENCY_KEY)) {
        setCurrency(String(values[CURRENCY_KEY]));
      }
      if (changed.some((item) => item.key === PRIVATE_MODE_KEY)) {
        setPrivateMode(values[PRIVATE_MODE_KEY] === true);
      }
      const theme = values[THEME_KEY];
      if (isTheme(theme)) applyTheme(theme);
      toast.add({ title: translate(nextLocale, "settings.saved"), type: "success" });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("records.requestFailed"));
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent) {
    const result = schema.safeParse(
      Object.fromEntries((items ?? []).map((item) => [item.key, currentValue(item)])),
    );
    const failed = items?.find((item) => item.key === result.error?.issues[0]?.path[0]);
    if (failed) {
      setSection(failed.module);
      setQuery("");
    }
    form.handleSubmit(save)(event);
  }

  const sectionName = (id: string) => t(`settings.module.${id}` as TranslationKey);
  const searching = query.trim() !== "";
  const matches = (item: SettingItemView) =>
    matchesSearch(
      [
        t(`settings.item.${item.key}` as TranslationKey),
        sectionName(item.module),
        ...(item.type === "select"
          ? item.options.map((option) => optionLabel(item.key, option))
          : []),
      ],
      query,
    );
  const dataMatches = matchesSearch(
    [sectionName(DATA_SECTION), t("settings.data.wipeTitle"), t("settings.data.wipeDescription")],
    query,
  );
  const groups = [...groupByModule(items ?? [])].sort(
    ([a], [b]) => Number(b === FIRST_SECTION) - Number(a === FIRST_SECTION),
  );
  const sections = [
    ...groups.filter(([, list]) => !searching || list.some(matches)).map(([id]) => id),
    ...(!searching || dataMatches ? [DATA_SECTION] : []),
  ];
  const shown = (id: string) => (searching ? sections.includes(id) : section === id);

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent
        closeLabel={t("common.close")}
        className="flex h-[min(36rem,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
      >
        <SidebarProvider className="min-h-0 flex-1 flex-col md:flex-row">
          <Sidebar
            collapsible="none"
            className="h-auto w-full shrink-0 border-b md:h-full md:w-56 md:border-r md:border-b-0"
          >
            <SidebarHeader>
              <SidebarInput
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label={t("settings.search")}
                placeholder={t("settings.search")}
              />
            </SidebarHeader>
            <SidebarContent>
              <SidebarGroup>
                <nav aria-label={t("settings.sections")}>
                  <SidebarMenu className="flex-row overflow-x-auto md:flex-col">
                    {sections.map((id) => (
                      <SidebarMenuItem key={id}>
                        <SidebarMenuButton
                          isActive={shown(id) && !searching}
                          aria-current={shown(id) && !searching ? "page" : undefined}
                          onClick={() => {
                            setSection(id);
                            setQuery("");
                          }}
                        >
                          {sectionName(id)}
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </nav>
              </SidebarGroup>
            </SidebarContent>
          </Sidebar>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <DialogHeader className="p-4 pr-12">
              <DialogTitle>{t("settings.title")}</DialogTitle>
              <DialogDescription>{t("settings.description")}</DialogDescription>
            </DialogHeader>
            <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 pb-4">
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
              {searching && sections.length === 0 && (
                <p className="text-muted-foreground text-sm">
                  {t("settings.noResults", { query: query.trim() })}
                </p>
              )}
              <form
                id={formId}
                ref={form.formRef}
                noValidate
                onSubmit={submit}
                className="flex flex-col gap-6 empty:hidden"
              >
                {groups.map(([module, moduleItems]) => (
                  <FieldSet key={module} hidden={!shown(module)}>
                    <FieldLegend>{sectionName(module)}</FieldLegend>
                    <FieldGroup>
                      {moduleItems.map((item) => (
                        <div
                          key={item.key}
                          data-setting-key={item.key}
                          hidden={searching && !matches(item)}
                          className="contents"
                        >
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
              </form>
              {shown(DATA_SECTION) && (
                <section className="flex flex-col items-start gap-2">
                  <h3 className="font-medium">{t("settings.data.wipeTitle")}</h3>
                  <p className="text-muted-foreground text-sm">
                    {t("settings.data.wipeDescription")}
                  </p>
                  <WipeDatabaseDrawer onWiped={onWiped} />
                </section>
              )}
            </div>
            <DialogFooter className="m-0">
              <DialogClose render={<Button variant="outline" />}>{t("common.close")}</DialogClose>
              <Button type="submit" form={formId} disabled={changed.length === 0 || saving}>
                {saving && <Spinner data-icon="inline-start" aria-hidden="true" />}
                {t("settings.save")}
              </Button>
            </DialogFooter>
          </div>
        </SidebarProvider>
      </DialogContent>
    </Dialog>
  );
}
