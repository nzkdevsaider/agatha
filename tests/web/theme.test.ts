import { describe, expect, test } from "bun:test";
import { isDarkTheme, themeColor } from "../../src/web/lib/theme";

describe("theme", () => {
  test("follows the OS only when set to system", () => {
    expect(isDarkTheme("system", true)).toBe(true);
    expect(isDarkTheme("system", false)).toBe(false);
    expect(isDarkTheme("light", true)).toBe(false);
    expect(isDarkTheme("dark", false)).toBe(true);
  });
});

describe("theme color", () => {
  test("matches the page background of the applied theme", () => {
    expect(themeColor(false)).toBe("#ffffff");
    expect(themeColor(true)).toBe("#0f1214");
  });
});
