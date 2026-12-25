import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { DEFAULT_CURRENCY, resolveCurrency } from "../../core/currency";
import { LOCALES, isLocale } from "../../core/locales";
import {
  LOCALE_TAGS,
  type Locale,
  formatCivilDate,
  formatCivilRange,
  formatMoney,
  formatTimestamp,
  maskSecret,
} from "../lib/utils";
import { type TranslationKey, en } from "./en";
import { es } from "./es";

export type { Locale };

type PluralBase = {
  [K in TranslationKey]: K extends `${infer Base}.one` ? Base : never;
}[TranslationKey];

export const LOCALE_STORAGE_KEY = "agatha.locale";

const PRIVATE_MODE_STORAGE_KEY = "agatha.privateMode";

const CURRENCY_STORAGE_KEY = "agatha.currency";

interface SecretFormatter {
  (text: string): string;
  (text: string | null | undefined): string | null | undefined;
}

const DICTIONARIES: Record<Locale, Record<TranslationKey, string>> = {
  en,
  es,
};

export function resolveInitialLocale(stored: string | null, navigatorLanguage?: string): Locale {
  if (isLocale(stored)) return stored;
  const browserLanguage = navigatorLanguage?.toLowerCase() ?? "";
  return LOCALES.find((locale) => browserLanguage.startsWith(locale)) ?? "en";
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

export function translatePlural(
  locale: Locale,
  base: PluralBase,
  count: number,
  vars?: Record<string, string | number>,
): string {
  const form = new Intl.PluralRules(LOCALE_TAGS[locale]).select(count) === "one" ? "one" : "other";
  return translate(locale, `${base}.${form}` as TranslationKey, {
    ...vars,
    count: new Intl.NumberFormat(LOCALE_TAGS[locale]).format(count),
  });
}

export interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  currency: string;
  setCurrency: (next: string) => void;
  privateMode: boolean;
  setPrivateMode: (next: boolean) => void;
  secret: SecretFormatter;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  tc: (base: PluralBase, count: number, vars?: Record<string, string | number>) => string;
  money: (amountCents: number) => string;
  date: (civilDate: string, options?: Intl.DateTimeFormatOptions) => string;
  range: (startDate: string, endDate: string) => string;
  timestamp: (isoInstant: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({
  children,
  initialLocale,
}: { children: ReactNode; initialLocale?: Locale }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    if (initialLocale) return initialLocale;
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

  const [currency, setCurrencyState] = useState(() =>
    resolveCurrency(
      typeof window === "undefined"
        ? DEFAULT_CURRENCY
        : window.localStorage.getItem(CURRENCY_STORAGE_KEY),
    ),
  );

  const setCurrency = useCallback((next: string) => {
    setCurrencyState(resolveCurrency(next));
    window.localStorage.setItem(CURRENCY_STORAGE_KEY, next);
  }, []);

  const [privateMode, setPrivateModeState] = useState(
    () =>
      typeof window !== "undefined" &&
      window.localStorage.getItem(PRIVATE_MODE_STORAGE_KEY) === "true",
  );

  const setPrivateMode = useCallback((next: boolean) => {
    setPrivateModeState(next);
    window.localStorage.setItem(PRIVATE_MODE_STORAGE_KEY, String(next));
  }, []);

  useEffect(() => {
    document.documentElement.toggleAttribute("data-private", privateMode);
  }, [privateMode]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = translate(locale, "app.documentTitle");
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute("content", translate(locale, "app.description"));
  }, [locale]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      currency,
      setCurrency,
      privateMode,
      setPrivateMode,
      secret: ((text: string | null | undefined) =>
        maskSecret(text, privateMode)) as SecretFormatter,
      t,
      tc: (base, count, vars) => translatePlural(locale, base, count, vars),
      money: (amountCents) => formatMoney(amountCents, locale, privateMode, currency),
      date: (civilDate, options) => formatCivilDate(civilDate, locale, options),
      range: (startDate, endDate) => formatCivilRange(startDate, endDate, locale),
      timestamp: (isoInstant) => formatTimestamp(isoInstant, locale),
    }),
    [locale, setLocale, privateMode, setPrivateMode, t, currency, setCurrency],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used inside I18nProvider");
  }
  return ctx;
}
