import { describe, expect, test } from "bun:test";
import { resolveCurrency } from "../../src/core/currency";
import { DashboardWidgetSchema } from "../../src/core/dashboard";
import { cents, formatMoney } from "../../src/core/money";
import { moduleSettingDefinitions } from "../../src/modules/registry";
import { SettingsService } from "../../src/services/settings-service";
import { formatMoney as formatWebMoney } from "../../src/web/lib/utils";
import { createTestEnv } from "../helpers/test-env";

describe("configurable currency", () => {
  test("formats cents in the given currency", () => {
    expect(formatMoney(cents(10366), "USD")).toBe("$103.66");
    expect(formatMoney(cents(-10366), "EUR")).toBe("-€103.66");
    expect(formatMoney(cents(50000), "JPY")).toBe("¥500");
  });

  test("the web formatter follows the currency and masks with its symbol", () => {
    expect(formatWebMoney(10366, "en", false, "EUR")).toBe("€103.66");
    expect(formatWebMoney(10366, "en", true, "EUR")).toBe("€••••");
  });

  test("anything that is not a currency code falls back to the default", () => {
    expect(resolveCurrency("EUR")).toBe("EUR");
    expect(resolveCurrency("nope")).toBe("USD");
    expect(resolveCurrency(undefined)).toBe("USD");
  });

  test("general.currency is a validated setting", () => {
    const env = createTestEnv();
    try {
      const settings = new SettingsService(env.handle, moduleSettingDefinitions());
      expect(settings.get<string>("general.currency")).toBe("USD");
      settings.set("general.currency", "EUR");
      expect(settings.get<string>("general.currency")).toBe("EUR");
      expect(() => settings.set("general.currency", "XX")).toThrow("general.currency");
    } finally {
      env.cleanup();
    }
  });

  test("a saved card with the old usd column format still validates", () => {
    const widget = {
      id: "saved",
      kind: "custom",
      title: { en: "Saved" },
      span: 4,
      spec: {
        root: "table",
        elements: {
          table: {
            type: "Table",
            props: {
              dataset: "accounts",
              columns: [{ field: "balance", label: "Balance", format: "usd" }],
            },
            children: [],
          },
        },
      },
    };
    expect(DashboardWidgetSchema.safeParse(widget).success).toBe(true);
  });
});
