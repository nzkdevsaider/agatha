import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCategories } from "@/hooks/use-categories";
import { useI18n } from "@/i18n";
import { api } from "@/lib/api";
import { Plus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { StepLayout } from "./StepLayout";
import { CATEGORY_GROUPS } from "./categories";

export function CategoriesStep({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const existing = useCategories().map((category) => category.name);
  const [selected, setSelected] = useState<string[]>([]);
  const [custom, setCustom] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const groups = CATEGORY_GROUPS.map((group) => ({
    id: group.id as "home" | "daily" | "life" | "other",
    names: group.categories.map((id) => t(`onboarding.category.${id}`)),
  }));
  const suggested = new Set(groups.flatMap((group) => group.names));
  const others = [...new Set([...existing, ...custom])].filter((name) => !suggested.has(name));
  if (others.length > 0) groups.push({ id: "other", names: others });
  const chosen = [...new Set([...existing, ...selected])];

  function addCustom(event: FormEvent) {
    event.preventDefault();
    const name = draft.trim();
    if (!name) return;
    setCustom((current) => [...current, name]);
    setSelected((current) => [...current, name]);
    setDraft("");
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      for (const name of selected) await api.createCategory(name);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("records.requestFailed"));
      setSaving(false);
    }
  }

  return (
    <StepLayout
      segment={4}
      title={t("onboarding.categories.title")}
      description={t("onboarding.categories.description")}
    >
      {groups.map((group) => (
        <div key={group.id} className="flex flex-col gap-2">
          <h2 className="text-muted-foreground text-xs">
            {t(`onboarding.categories.group.${group.id}`)}
          </h2>
          <ToggleGroup
            multiple
            variant="outline"
            aria-label={t(`onboarding.categories.group.${group.id}`)}
            className="w-full flex-wrap"
            value={chosen}
            onValueChange={(next) =>
              setSelected((current) => [
                ...current.filter((name) => !group.names.includes(name)),
                ...next.filter((name) => group.names.includes(name)),
              ])
            }
          >
            {group.names.map((name) => (
              <ToggleGroupItem
                key={name}
                value={name}
                disabled={existing.includes(name)}
                className="rounded-full aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              >
                {name}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ))}
      <form onSubmit={addCustom} className="flex gap-2">
        <Input
          aria-label={t("onboarding.categories.custom")}
          placeholder={t("onboarding.categories.custom")}
          maxLength={60}
          autoComplete="off"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button
          type="submit"
          variant="outline"
          size="icon"
          aria-label={t("onboarding.categories.add")}
          title={t("onboarding.categories.add")}
        >
          <Plus aria-hidden="true" />
        </Button>
      </form>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button size="lg" disabled={chosen.length === 0 || saving} onClick={save}>
        {saving && <Spinner data-icon="inline-start" />}
        {t("onboarding.continue")}
      </Button>
    </StepLayout>
  );
}
