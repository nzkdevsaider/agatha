import { describe, expect, test } from "bun:test";
import { MASKED_TEXT, formatMoney, maskSecret } from "../../src/web/lib/utils";

describe("private mode masking", () => {
  test("masks every amount with the same fixed width", () => {
    expect(formatMoney(53400, "es", true)).toBe("$••••");
    expect(formatMoney(-12345670, "en", true)).toBe("$••••");
  });

  test("keeps amounts visible when private mode is off", () => {
    expect(formatMoney(53400, "es", false)).toBe("$534.00");
    expect(formatMoney(53400, "es")).toBe("$534.00");
  });

  test("masks names and keeps empty values empty", () => {
    expect(maskSecret("Banco General •••• 0000", true)).toBe(MASKED_TEXT);
    expect(maskSecret("Banco General", false)).toBe("Banco General");
    expect(maskSecret(null, true)).toBeNull();
    expect(maskSecret("", true)).toBe("");
  });
});
