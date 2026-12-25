export const CURRENCY_KEY = "general.currency";
export const DEFAULT_CURRENCY = "USD";
export const CURRENCIES = Intl.supportedValuesOf("currency") as [string, ...string[]];

export function resolveCurrency(value: unknown): string {
  return typeof value === "string" && CURRENCIES.includes(value) ? value : DEFAULT_CURRENCY;
}
