import { type DashboardWidget, titleIn } from "../../core/dashboard";
import { useI18n } from "../i18n";
import type { TranslationKey } from "../i18n/en";

const SECTION_TITLE_KEYS: Record<"balances" | "leaks" | "forecast", TranslationKey> = {
  balances: "dashboard.balancesTitle",
  leaks: "dashboard.leaksTitle",
  forecast: "dashboard.forecastTitle",
};

function defaultTitleKey(widget: Exclude<DashboardWidget, { kind: "custom" }>): TranslationKey {
  if (widget.kind === "metric") return `dashboard.metric.${widget.metric}` as TranslationKey;
  if (widget.kind === "section") return SECTION_TITLE_KEYS[widget.section];
  return `dashboard.dataset.${widget.dataset}` as TranslationKey;
}

export function useWidgetTitle(): (widget: DashboardWidget) => string {
  const { t, locale } = useI18n();
  return (widget) => {
    const title = titleIn(widget.title, locale);
    if (title) return title;
    return widget.kind === "custom" ? "" : t(defaultTitleKey(widget));
  };
}
