import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export type Locale = "en" | "es";

export const LOCALE_TAGS: Record<Locale, string> = { en: "en-US", es: "es-PA" };

const PANAMA_TIME_ZONE = "America/Panama";

export function formatMoney(amountCents: number, locale: Locale = "en"): string {
  return new Intl.NumberFormat(LOCALE_TAGS[locale], {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
  }).format(amountCents / 100);
}

function civilDateToInstant(civilDate: string): Date {
  return new Date(`${civilDate.slice(0, 10)}T12:00:00Z`);
}

export function formatCivilDate(
  civilDate: string,
  locale: Locale = "en",
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" },
): string {
  return new Intl.DateTimeFormat(LOCALE_TAGS[locale], {
    timeZone: PANAMA_TIME_ZONE,
    ...options,
  }).format(civilDateToInstant(civilDate));
}

export function formatCivilRange(startDate: string, endDate: string, locale: Locale = "en") {
  return new Intl.DateTimeFormat(LOCALE_TAGS[locale], {
    timeZone: PANAMA_TIME_ZONE,
    day: "numeric",
    month: "short",
  }).formatRange(civilDateToInstant(startDate), civilDateToInstant(endDate));
}

export function formatTimestamp(isoInstant: string, locale: Locale = "en"): string {
  return new Intl.DateTimeFormat(LOCALE_TAGS[locale], {
    timeZone: PANAMA_TIME_ZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(isoInstant));
}

export function dollarsToCents(text: string): number | null {
  if (text.trim() === "") return null;
  const cents = Math.round(Number(text) * 100);
  return Number.isFinite(cents) ? cents : null;
}
