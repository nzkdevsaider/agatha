import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

import { DEFAULT_CURRENCY } from "../../core/currency";
import type { Locale } from "../../core/locales";

export type { Locale };

export const LOCALE_TAGS: Record<Locale, string> = { en: "en-US", es: "es-419" };

const CIVIL_DATE_TIME_ZONE = "UTC";

export const MASKED_TEXT = "••••••";

export function maskSecret(text: string, privateMode: boolean): string;
export function maskSecret(
  text: string | null | undefined,
  privateMode: boolean,
): string | null | undefined;
export function maskSecret(text: string | null | undefined, privateMode: boolean) {
  return privateMode && text ? MASKED_TEXT : text;
}

export function formatMoney(
  amountCents: number,
  locale: Locale = "en",
  privateMode = false,
  currency = DEFAULT_CURRENCY,
): string {
  const formatter = new Intl.NumberFormat(LOCALE_TAGS[locale], {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
  });
  if (!privateMode) return formatter.format(amountCents / 100);
  const symbol = formatter.formatToParts(0).find((part) => part.type === "currency")?.value;
  return `${symbol}••••`;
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
    timeZone: CIVIL_DATE_TIME_ZONE,
    ...options,
  }).format(civilDateToInstant(civilDate));
}

export function formatCivilRange(startDate: string, endDate: string, locale: Locale = "en") {
  return new Intl.DateTimeFormat(LOCALE_TAGS[locale], {
    timeZone: CIVIL_DATE_TIME_ZONE,
    day: "numeric",
    month: "short",
  }).formatRange(civilDateToInstant(startDate), civilDateToInstant(endDate));
}

const RELATIVE_UNITS = [
  { unit: "minute", seconds: 60, limit: 60 },
  { unit: "hour", seconds: 3_600, limit: 24 },
  { unit: "day", seconds: 86_400, limit: 7 },
] as const;

export function formatRelativeTime(isoInstant: string, locale: Locale = "en", now = new Date()) {
  const instant = new Date(isoInstant);
  const elapsedSeconds = Math.max(0, (now.getTime() - instant.getTime()) / 1000);
  const relative = new Intl.RelativeTimeFormat(LOCALE_TAGS[locale], { numeric: "auto" });
  if (elapsedSeconds < 60) return relative.format(0, "second");
  for (const { unit, seconds, limit } of RELATIVE_UNITS) {
    const count = Math.floor(elapsedSeconds / seconds);
    if (count < limit) return relative.format(-count, unit);
  }
  return new Intl.DateTimeFormat(LOCALE_TAGS[locale], {
    day: "numeric",
    month: "numeric",
    year: "numeric",
  }).format(instant);
}

export function formatTimestamp(isoInstant: string, locale: Locale = "en"): string {
  return new Intl.DateTimeFormat(LOCALE_TAGS[locale], {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(isoInstant));
}

export function dollarsToCents(text: string): number | null {
  if (text.trim() === "") return null;
  const cents = Math.round(Number(text) * 100);
  return Number.isFinite(cents) ? cents : null;
}
