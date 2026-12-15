import { describe, expect, test } from "bun:test";
import { en } from "../../src/web/i18n/en";
import { es } from "../../src/web/i18n/es";
import { resolveInitialLocale, translate } from "../../src/web/i18n/index";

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

  test("interpolates variables cleanly in both locales", () => {
    expect(translate("en", "mission.dailyRunway", { amount: "$6.91", days: 15 })).toBe(
      "$6.91 / day across 15 remaining days",
    );
    expect(translate("es", "mission.dailyRunway", { amount: "$6.91", days: 15 })).toBe(
      "$6.91 / día en 15 días restantes",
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
});
