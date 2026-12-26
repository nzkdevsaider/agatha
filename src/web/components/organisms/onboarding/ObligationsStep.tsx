import { DueDayField, dueDayForCycle } from "@/components/molecules/DueDayField";
import { CardDialog } from "@/components/organisms/cards/CardDialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCategories } from "@/hooks/use-categories";
import { useI18n } from "@/i18n";
import { type AccountView, type TemplateView, api } from "@/lib/api";
import { useCatalogRefresh } from "@/lib/catalog-events";
import { fv, useZodForm } from "@/lib/zod-form";
import { Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { z } from "zod";
import { StepLayout } from "./StepLayout";

const CARD_KINDS = ["credit", "debit"] as const;
const SUBSCRIPTION_SUGGESTIONS = [
  "gym",
  "musicStreaming",
  "videoStreaming",
  "cloudStorage",
  "software",
] as const;

type CardKind = (typeof CARD_KINDS)[number];
type Source = { slug: "subscriptions" | "cards"; cardId?: string };

const CYCLES = ["Q15", "Q30"] as const;

type Cycle = (typeof CYCLES)[number];

const obligationSchema = z.object({
  name: fv.text(100),
  expected: fv.money({ allowZero: false }),
  dueDay: fv.integer(1, 31),
  category: fv.choice(),
});

export function ObligationsStep({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const { t, money } = useI18n();
  const id = useId();
  const categories = useCategories()
    .filter((category) => category.isActive)
    .map((category) => category.name);
  const [accounts, setAccounts] = useState<AccountView[]>([]);
  const [source, setSource] = useState<Source | null>(null);
  const [newCardKind, setNewCardKind] = useState<CardKind | null>(null);
  const [draft, setDraft] = useState<{ focus: "name" | "expected" } | null>(null);
  const [added, setAdded] = useState<TemplateView[]>([]);
  const [name, setName] = useState("");
  const [expected, setExpected] = useState("");
  const [cycle, setCycle] = useState<Cycle>("Q15");
  const [dueDay, setDueDay] = useState(dueDayForCycle("Q15", "15"));
  const [category, setCategory] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useZodForm(obligationSchema, {
    name,
    expected,
    dueDay: dueDayForCycle(cycle, dueDay),
    category,
  });

  const fail = useCallback(
    (err: unknown) => setError(err instanceof Error ? err.message : t("obligations.saveFailed")),
    [t],
  );
  const reload = useCallback(async () => {
    setAccounts((await api.getAccounts()).items);
    const { items } = await api.getTemplates();
    setAdded(items.filter((template) => template.isActive));
  }, []);

  const refresh = useCallback(() => reload().catch(fail), [reload, fail]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useCatalogRefresh(refresh);

  const focusId = draft && form.field(draft.focus).id;

  useEffect(() => {
    if (draft && focusId) document.getElementById(focusId)?.focus();
  }, [draft, focusId]);

  async function submit(values: z.output<typeof obligationSchema>) {
    setPending(true);
    setError(null);
    try {
      const obligationTypeId =
        source &&
        (await api.getObligationTypes()).items.find((type) => type.slug === source.slug)?.id;
      await api.createTemplate({
        obligationTypeId: obligationTypeId ?? undefined,
        cardId: source?.cardId,
        name: values.name,
        type: "RealExpense",
        category: values.category,
        expectedCents: values.expected,
        assignedCycle: cycle,
        dueDay: values.dueDay,
        cadence: "monthly",
        accountId: accounts.find((account) => account.type !== "CreditCard")?.id,
      });
      await reload();
      setName("");
      setExpected("");
      setSource(null);
      setDraft(null);
      if (source?.slug === "cards") setCategory("");
      form.reset();
    } catch (err) {
      fail(err);
    } finally {
      setPending(false);
    }
  }

  function suggest(nextName: string, nextCategory: string, nextSource: Source | null = null) {
    setName(nextName);
    setCategory(nextCategory);
    setSource(nextSource);
    form.edit("name");
    form.edit("category");
    setDraft({ focus: nextName ? "expected" : "name" });
  }

  const subscriptions = t("onboarding.category.subscriptions");
  const subscriptionNames = SUBSCRIPTION_SUGGESTIONS.map((key) =>
    t(`onboarding.suggestion.${key}`),
  );
  const suggestionGroups = [
    {
      id: "cards",
      items: CARD_KINDS.map((kind) => ({
        label: t(`onboarding.suggestion.${kind}`),
        select: () => setNewCardKind(kind),
      })),
    },
    {
      id: "subscriptions",
      items: subscriptionNames.map((label) => ({
        label,
        select: () => suggest(label, subscriptions, { slug: "subscriptions" }),
      })),
    },
    {
      id: "other",
      items: [
        {
          label: t("onboarding.suggestion.debt"),
          select: () => suggest(t("onboarding.suggestion.debt"), "Debt"),
        },
        ...categories
          .filter((option) => option !== subscriptions && !subscriptionNames.includes(option))
          .map((label) => ({ label, select: () => suggest(label, label) })),
      ],
    },
  ] as const;
  const categoryOptions =
    category && !categories.includes(category) ? [category, ...categories] : categories;

  async function remove(templateId: string) {
    setError(null);
    try {
      await api.deleteTemplate(templateId);
      await reload();
    } catch (err) {
      fail(err);
    }
  }

  return (
    <StepLayout
      segment={5}
      title={t("onboarding.obligations.title")}
      description={t("onboarding.obligations.description")}
      onBack={onBack}
    >
      <div className="flex flex-col gap-3">
        <p className="text-muted-foreground text-xs">{t("onboarding.obligations.suggestions")}</p>
        {suggestionGroups.map((group) => (
          <fieldset key={group.id} className="flex flex-wrap gap-2">
            <legend className="mb-2 font-medium text-xs">
              {t(`onboarding.suggestion.group.${group.id}`)}
            </legend>
            {group.items.map((item) => (
              <Button
                key={item.label}
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={item.select}
              >
                {item.label}
              </Button>
            ))}
            {group.id === "other" && (
              <Button
                variant="outline"
                size="sm"
                className="rounded-full border-dashed"
                onClick={() => suggest("", "")}
              >
                <Plus data-icon="inline-start" />
                {t("onboarding.suggestion.custom")}
              </Button>
            )}
          </fieldset>
        ))}
      </div>
      {draft && (
        <form ref={form.formRef} noValidate onSubmit={form.handleSubmit(submit)}>
          <FieldGroup>
            <Field data-invalid={form.invalid("name")}>
              <FieldLabel htmlFor={form.field("name").id}>{t("obligations.field.name")}</FieldLabel>
              <Input
                {...form.field("name")}
                maxLength={100}
                autoComplete="off"
                placeholder={t("obligations.placeholder.name")}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              <FieldError id={form.errorId("name")}>{form.error("name")}</FieldError>
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field data-invalid={form.invalid("expected")}>
                <FieldLabel htmlFor={form.field("expected").id}>
                  {t("obligations.field.expected")}
                </FieldLabel>
                <Input
                  {...form.field("expected")}
                  inputMode="decimal"
                  className="tabular-nums"
                  placeholder={t("obligations.placeholder.amount")}
                  value={expected}
                  onChange={(event) => setExpected(event.target.value)}
                />
                <FieldError id={form.errorId("expected")}>{form.error("expected")}</FieldError>
              </Field>
              {source?.slug !== "cards" && (
                <Field data-invalid={form.invalid("category")}>
                  <FieldLabel htmlFor={form.field("category").id}>
                    {t("obligations.field.category")}
                  </FieldLabel>
                  <Select
                    value={category || null}
                    onValueChange={(next) => {
                      form.edit("category");
                      setCategory(next ?? "");
                    }}
                  >
                    <SelectTrigger {...form.select("category")} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {categoryOptions.map((option) => (
                          <SelectItem key={option} value={option}>
                            {option}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <FieldError id={form.errorId("category")}>{form.error("category")}</FieldError>
                </Field>
              )}
              <Field>
                <FieldLabel id={`${id}-cycle`}>{t("obligations.field.cycle")}</FieldLabel>
                <ToggleGroup
                  aria-labelledby={`${id}-cycle`}
                  variant="outline"
                  value={[cycle]}
                  onValueChange={(values) => {
                    const next = CYCLES.find(
                      (option) => values.includes(option) && option !== cycle,
                    );
                    if (!next) return;
                    setCycle(next);
                    setDueDay((current) => dueDayForCycle(next, current));
                  }}
                >
                  {CYCLES.map((option) => (
                    <ToggleGroupItem
                      key={option}
                      value={option}
                      className="aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                    >
                      {option}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </Field>
              <DueDayField
                id={`${id}-day`}
                label={t("obligations.field.dueDay")}
                hint={t("obligations.dueDayHint")}
                cycle={cycle}
                value={dueDay}
                onChange={setDueDay}
              />
            </div>
            <Button type="submit" variant="outline" disabled={pending}>
              {pending && <Spinner data-icon="inline-start" />}
              {t("onboarding.obligations.add")}
            </Button>
          </FieldGroup>
        </form>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {added.length > 0 && (
        <ul aria-label={t("onboarding.obligations.added")} className="flex flex-col gap-2">
          {added.map((template) => (
            <li key={template.id} className="flex items-center gap-2 rounded-lg border px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-sm">{template.name}</p>
                <p className="text-muted-foreground text-xs tabular-nums">
                  {t("onboarding.obligations.summary", {
                    amount: money(template.expectedCents),
                    cycle: template.assignedCycle,
                    day: template.dueDay,
                  })}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("onboarding.obligations.remove", { name: template.name })}
                title={t("onboarding.obligations.remove", { name: template.name })}
                onClick={() => void remove(template.id)}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button size="lg" disabled={added.length === 0} onClick={onDone}>
        {t("onboarding.continue")}
      </Button>
      {added.length === 0 && (
        <Button variant="ghost" onClick={onDone}>
          {t("onboarding.obligations.later")}
        </Button>
      )}
      <CardDialog
        target={newCardKind ? "create" : null}
        initialKind={newCardKind ?? undefined}
        accounts={accounts}
        onClose={() => setNewCardKind(null)}
        onSaved={async (card) => {
          setNewCardKind(null);
          suggest(card.label, "Debt", { slug: "cards", cardId: card.id });
        }}
      />
    </StepLayout>
  );
}
