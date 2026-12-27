import { LOCALE_TAGS, type Locale } from "./utils";

export function currencyLabel(code: string, locale: Locale): string {
  const name = new Intl.DisplayNames(LOCALE_TAGS[locale], { type: "currency" }).of(code);
  return name && name !== code ? `${code} (${name})` : code;
}
