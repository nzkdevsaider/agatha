import { type Locale, translate } from "@/i18n";
import type { TranslationKey } from "@/i18n/en";
import { isLocale } from "../../core/locales";

export const STORY_LOCALE: Locale = "en";

const activeLocale = (): Locale => {
  const documentLocale = document.documentElement.lang;
  return isLocale(documentLocale) ? documentLocale : STORY_LOCALE;
};

export const text = (key: TranslationKey, vars?: Record<string, string | number>) =>
  translate(activeLocale(), key, vars);
