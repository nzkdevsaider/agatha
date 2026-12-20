import { describe, expect, test } from "bun:test";
import { matchesSearch } from "../../src/web/lib/search";

describe("matchesSearch", () => {
  test("ignores case and accents on both sides", () => {
    expect(matchesSearch("Categorías", "categorias")).toBe(true);
    expect(matchesSearch("Configuracion", "CONFIGURACIÓN")).toBe(true);
  });

  test("needs every word of the query, in any order", () => {
    expect(matchesSearch("Banco General Checking", "checking banco")).toBe(true);
    expect(matchesSearch("Banco General Checking", "banco ahorros")).toBe(false);
  });

  test("matches any of several texts", () => {
    expect(matchesSearch(["Visa Platinum", "4821"], "4821")).toBe(true);
  });

  test("an empty query matches everything", () => {
    expect(matchesSearch("Rent", "   ")).toBe(true);
  });
});
