import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useI18n } from "@/i18n";
import { api } from "@/lib/api";
import { applyTheme, storedTheme } from "@/lib/theme";
import { useId, useState } from "react";
import { LOCALES } from "../../../../core/locales";
import { THEMES } from "../../../../core/themes";
import { StepLayout } from "./StepLayout";

export function PreferencesStep({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const { t, locale, setLocale } = useI18n();
  const id = useId();
  const [theme, setTheme] = useState(storedTheme);
  const [error, setError] = useState<string | null>(null);

  function persist(key: string, value: string) {
    setError(null);
    api
      .updateSetting(key, value)
      .catch((err) => setError(err instanceof Error ? err.message : t("records.requestFailed")));
  }

  return (
    <StepLayout
      segment={5}
      title={t("onboarding.preferences.title")}
      description={t("onboarding.preferences.description")}
      onBack={onBack}
    >
      <Field>
        <FieldLabel id={`${id}-theme`}>{t("onboarding.preferences.theme")}</FieldLabel>
        <ToggleGroup
          aria-labelledby={`${id}-theme`}
          variant="outline"
          className="w-full"
          value={[theme]}
          onValueChange={(values) => {
            const next = THEMES.find((option) => values.includes(option) && option !== theme);
            if (!next) return;
            setTheme(next);
            applyTheme(next);
            persist("general.theme", next);
          }}
        >
          {THEMES.map((option) => (
            <ToggleGroupItem
              key={option}
              value={option}
              className="flex-1 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {t(`settings.option.general.theme.${option}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
      <Field>
        <FieldLabel id={`${id}-language`}>{t("onboarding.preferences.language")}</FieldLabel>
        <ToggleGroup
          aria-labelledby={`${id}-language`}
          variant="outline"
          className="w-full"
          value={[locale]}
          onValueChange={(values) => {
            const next = LOCALES.find((option) => values.includes(option) && option !== locale);
            if (!next) return;
            setLocale(next);
            persist("general.locale", next);
          }}
        >
          {LOCALES.map((option) => (
            <ToggleGroupItem
              key={option}
              value={option}
              className="flex-1 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {t(`settings.option.general.locale.${option}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button size="lg" onClick={onDone}>
        {t("onboarding.continue")}
      </Button>
    </StepLayout>
  );
}
