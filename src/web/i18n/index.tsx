import { type ReactNode, createContext, useCallback, useContext, useEffect, useState } from "react";
import { type TranslationKey, en } from "./en";
import { es } from "./es";

export type Locale = "en" | "es";

export const LOCALE_STORAGE_KEY = "agatha.locale";

const DICTIONARIES: Record<Locale, Record<TranslationKey, string>> = {
  en,
  es,
};

export function resolveInitialLocale(stored: string | null, navigatorLanguage?: string): Locale {
  if (stored === "en" || stored === "es") {
    return stored;
  }
  if (navigatorLanguage?.toLowerCase().startsWith("es")) {
    return "es";
  }
  return "en";
}

export function translate(
  locale: Locale,
  key: TranslationKey,
  vars?: Record<string, string | number>,
): string {
  let text = DICTIONARIES[locale][key];
  if (!vars) return text;
  for (const [k, v] of Object.entries(vars)) {
    text = text.replaceAll(`{${k}}`, String(v));
  }
  return text;
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    if (typeof window === "undefined") return "en";
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    return resolveInitialLocale(stored, window.navigator.language);
  });

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => translate(locale, key, vars),
    [locale],
  );

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = translate(locale, "app.documentTitle");
  }, [locale]);

  return <I18nContext.Provider value={{ locale, setLocale, t }}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used inside I18nProvider");
  }
  return ctx;
}
