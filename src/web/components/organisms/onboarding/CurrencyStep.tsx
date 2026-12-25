import { FilterSelect } from "@/components/molecules/FilterSelect";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { api } from "@/lib/api";
import { currencyLabel } from "@/lib/currency-label";
import { useId, useMemo, useState } from "react";
import { CURRENCIES, CURRENCY_KEY } from "../../../../core/currency";
import { StepLayout } from "./StepLayout";

export function CurrencyStep({ onDone }: { onDone: () => void }) {
  const { t, locale, currency, setCurrency } = useI18n();
  const id = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const items = useMemo(
    () => CURRENCIES.map((code) => ({ value: code, label: currencyLabel(code, locale) })),
    [locale],
  );

  async function save() {
    setPending(true);
    setError(null);
    try {
      await api.updateSetting(CURRENCY_KEY, currency);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("records.requestFailed"));
      setPending(false);
    }
  }

  return (
    <StepLayout
      segment={1}
      mood="hello"
      title={t("onboarding.currency.title")}
      description={t("onboarding.currency.description")}
    >
      <FilterSelect
        id={`${id}-currency`}
        label={t("onboarding.currency.field")}
        value={currency}
        onChange={(next) => next !== null && setCurrency(next)}
        items={items}
      />
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button size="lg" disabled={pending} onClick={() => void save()}>
        {t("onboarding.continue")}
      </Button>
    </StepLayout>
  );
}
