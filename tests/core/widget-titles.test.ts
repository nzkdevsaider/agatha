import { describe, expect, test } from "bun:test";
import {
  DEFAULT_DASHBOARD_LAYOUT,
  DashboardLayoutSchema,
  DashboardWidgetSchema,
  renameWidget,
  titleIn,
} from "../../src/core/dashboard";
import { LOCALES, isLocale } from "../../src/core/locales";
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
    expect(LOCALES.every(isLocale)).toBe(true);
    for (const other of ["fr", "", null, 1]) expect(isLocale(other)).toBe(false);
  });

  test("a layout saved before titles per language and table options still loads", () => {
    const legacy = {
      widgets: [
        { id: "a", kind: "metric", metric: "freeCash", title: "Mi efectivo" },
        { id: "b", kind: "section", section: "leaks", span: 6, rows: 2, x: 0, y: 3 },
        {
          id: "c",
          kind: "custom",
          title: "Fugas",
          spec: {
            root: "t",
            elements: {
              t: {
                type: "Table",
                props: {
                  dataset: "unpaidObligations",
                  columns: [{ field: "name", label: "Nombre", format: "text" }],
                },
                children: [],
                visible: [{ $state: "/rows/unpaidObligations", gt: 0 }],
              },
            },
          },
        },
      ],
    };
    expect(DashboardLayoutSchema.safeParse(legacy).success).toBe(true);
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

describe("default cards", () => {
  test("the dashboard ships six cards, each titled in every supported language", () => {
    const widgets = DEFAULT_DASHBOARD_LAYOUT.widgets;
    expect(widgets.map((widget) => [widget.id, titleIn(widget.title, "es")])).toEqual([
      ["free-cash", "Dinero libre"],
      ["daily-allowance", "Disponible por día"],
      ["committed", "Comprometido del ciclo"],
      ["spending-by-category", "Gastos por categoría"],
      ["forecast-chart", "Pronóstico"],
      ["balances", "Saldos"],
    ]);
    for (const widget of widgets) {
      for (const locale of LOCALES) {
        expect(typeof widget.title === "object" && widget.title[locale]).toBeTruthy();
      }
    }
  });

  test("spending by category is a pie chart of the cycle's expenses and forecast is a bar chart", () => {
    const byId = new Map(DEFAULT_DASHBOARD_LAYOUT.widgets.map((widget) => [widget.id, widget]));
    const spending = byId.get("spending-by-category");
    const forecast = byId.get("forecast-chart");
    expect(spending?.kind === "chart" && spending.dataset).toBe("spendingByCategory");
    expect(spending?.kind === "chart" && JSON.stringify(spending.spec)).toContain('"arc"');
    expect(forecast?.kind === "chart" && JSON.stringify(forecast.spec)).toContain('"bar"');
  });
});
