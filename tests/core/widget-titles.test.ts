import { describe, expect, test } from "bun:test";
import { DashboardWidgetSchema, renameWidget, titleIn } from "../../src/core/dashboard";
import { LOCALES } from "../../src/core/locales";
import { widgetName } from "../../src/services/dashboard-service";

const metric = { id: "free-cash", kind: "metric", metric: "freeCash" } as const;

describe("localized card titles", () => {
  test("a card title can be given per language, and a missing language inherits one that exists", () => {
    expect(titleIn({ es: "Dinero libre", en: "Free cash" }, "en")).toBe("Free cash");
    expect(titleIn({ es: "Dinero libre" }, "en")).toBe("Dinero libre");
    expect(titleIn({ en: "Free cash" }, "es")).toBe("Free cash");
    expect(titleIn("Mi tarjeta", "en")).toBe("Mi tarjeta");
    expect(titleIn(undefined, "es")).toBeUndefined();
  });

  test("the schema takes a plain title or titles keyed by a known language, never an empty or unknown one", () => {
    const parse = (title: unknown) => DashboardWidgetSchema.safeParse({ ...metric, title }).success;
    expect(parse("Dinero libre")).toBe(true);
    expect(parse({ es: "Dinero libre", en: "Free cash" })).toBe(true);
    expect(parse({ en: "Free cash" })).toBe(true);
    expect(parse({})).toBe(false);
    expect(parse({ fr: "Argent libre" })).toBe(false);
  });

  test("every supported language comes from one list", () => {
    expect(LOCALES).toEqual(["es", "en"]);
  });

  test("a card is named in the asked language, falling back to its other title, then to the default name", () => {
    expect(widgetName({ ...metric, title: { es: "Dinero libre", en: "Free cash" } }, "en")).toBe(
      "Free cash",
    );
    expect(widgetName({ ...metric, title: { es: "Dinero libre" } }, "en")).toBe("Dinero libre");
    expect(widgetName(metric, "es")).toBe("Efectivo libre");
  });

  test("renaming changes only the active language and keeps what the other language showed", () => {
    const plain = { widgets: [{ ...metric, title: "Mi efectivo" }] };
    expect(renameWidget(plain, "free-cash", "My cash", "en").widgets[0]?.title).toEqual({
      es: "Mi efectivo",
      en: "My cash",
    });

    expect(renameWidget(plain, "free-cash", " ", "en").widgets[0]).toEqual(metric);

    const localized = { widgets: [{ ...metric, title: { es: "Dinero libre", en: "Free cash" } }] };
    expect(renameWidget(localized, "free-cash", "Plata libre", "es").widgets[0]?.title).toEqual({
      es: "Plata libre",
      en: "Free cash",
    });
    expect(renameWidget(localized, "free-cash", "  ", "es").widgets[0]?.title).toEqual({
      en: "Free cash",
    });
    expect(
      renameWidget({ widgets: [{ ...metric, title: { es: "Solo" } }] }, "free-cash", "", "es")
        .widgets[0],
    ).toEqual(metric);
  });
});
