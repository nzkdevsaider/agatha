import { useI18n } from "@/i18n";
import { LOCALE_TAGS } from "@/lib/utils";
import { useMemo } from "react";

export function useMonthNames(): string[] {
  const { locale } = useI18n();
  return useMemo(() => {
    const formatter = new Intl.DateTimeFormat(LOCALE_TAGS[locale], {
      month: "long",
      timeZone: "UTC",
    });
    return Array.from({ length: 12 }, (_, index) => {
      const name = formatter.format(new Date(Date.UTC(2000, index, 15)));
      return name.charAt(0).toLocaleUpperCase(LOCALE_TAGS[locale]) + name.slice(1);
    });
  }, [locale]);
}
