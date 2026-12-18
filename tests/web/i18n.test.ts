import { describe, expect, test } from "bun:test";
import { moduleSettingDefinitions } from "../../src/modules/registry";
import { en } from "../../src/web/i18n/en";
import { es } from "../../src/web/i18n/es";
import { resolveInitialLocale, translate, translatePlural } from "../../src/web/i18n/index";
import { formatCivilDate, formatCivilRange, formatMoney } from "../../src/web/lib/utils";

function extractPlaceholders(value: string): string[] {
  const matches = value.match(/\{[a-zA-Z0-9_]+\}/g) ?? [];
  return [...new Set(matches)].sort();
}

describe("i18n dictionaries and helpers (EN / ES)", () => {
  test("maintains exact key parity and non-empty strings between EN and ES", () => {
    const enKeys = Object.keys(en).sort();
    const esKeys = Object.keys(es).sort();
    expect(esKeys).toEqual(enKeys);

    for (const key of enKeys) {
      expect(en[key as keyof typeof en].trim().length).toBeGreaterThan(0);
      expect(es[key as keyof typeof es].trim().length).toBeGreaterThan(0);
    }
  });

  test("preserves identical interpolation placeholders in EN and ES", () => {
    for (const key of Object.keys(en) as Array<keyof typeof en>) {
      expect(extractPlaceholders(es[key])).toEqual(extractPlaceholders(en[key]));
    }
  });

  test("page metadata is Agatha with a localized description", () => {
    expect(translate("es", "app.documentTitle")).toBe("Agatha");
    expect(translate("en", "app.documentTitle")).toBe("Agatha");
    expect(translate("es", "app.description")).toBe("Gestión financiera personal sencilla");
    expect(translate("en", "app.description")).toBe("Simple personal finance management");
  });

  test("interpolates variables cleanly in both locales", () => {
    expect(translatePlural("en", "dashboard.dailyRunway", 15, { amount: "$6.91" })).toBe(
      "$6.91 / day across 15 remaining days",
    );
    expect(translatePlural("es", "dashboard.dailyRunway", 15, { amount: "$6.91" })).toBe(
      "$6.91 / día en 15 días restantes",
    );
    expect(translatePlural("en", "dashboard.dailyRunway", 1, { amount: "$6.91" })).toBe(
      "$6.91 / day on the last remaining day",
    );
    expect(translatePlural("es", "dashboard.dailyRunway", 1, { amount: "$6.91" })).toBe(
      "$6.91 / día en el último día restante",
    );
  });

  test("resolves initial locale with localStorage > navigator.language > fallback", () => {
    expect(resolveInitialLocale("es", "en-US")).toBe("es");
    expect(resolveInitialLocale("en", "es-PA")).toBe("en");
    expect(resolveInitialLocale(null, "es-PA")).toBe("es");
    expect(resolveInitialLocale(null, "en-US")).toBe("en");
    expect(resolveInitialLocale("invalid", "es-419")).toBe("es");
    expect(resolveInitialLocale(null, undefined)).toBe("en");
  });

  test("picks the plural form from Intl.PluralRules", () => {
    expect(translatePlural("en", "cycle.daysLeft", 1)).toBe("1 day left");
    expect(translatePlural("en", "cycle.daysLeft", 15)).toBe("15 days left");
    expect(translatePlural("es", "cycle.daysLeft", 1)).toBe("Queda 1 día");
    expect(translatePlural("es", "cycle.daysLeft", 1000000)).toBe("Quedan 1,000,000 días");
  });

  test("formats money and civil dates for each locale", () => {
    expect(formatMoney(-12345670, "en")).toBe("-$123,456.70");
    expect(formatMoney(53400, "es")).toBe("$534.00");
    expect(formatCivilDate("2026-12-15", "en")).toBe("Dec 15");
    expect(formatCivilDate("2026-12-15", "es")).toBe("15 dic");
    expect(formatCivilRange("2026-12-15", "2026-12-29", "en")).toBe("Dec 15 – 29");
  });
});

describe("settings dialog translations", () => {
  test("every module setting has a group title, label and option labels", () => {
    for (const definition of moduleSettingDefinitions()) {
      expect(en).toHaveProperty([`settings.module.${definition.module}`]);
      expect(en).toHaveProperty([`settings.item.${definition.key}`]);
      if (definition.type === "select") {
        for (const option of definition.options) {
          expect(en).toHaveProperty([`settings.option.${definition.key}.${option}`]);
        }
      }
    }
  });
});
