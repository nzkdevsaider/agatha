import { type Locale, translate } from "@/i18n";
import type { TranslationKey } from "@/i18n/en";

export const STORY_LOCALE: Locale = "en";

export const text = (key: TranslationKey, vars?: Record<string, string | number>) =>
  translate(STORY_LOCALE, key, vars);
