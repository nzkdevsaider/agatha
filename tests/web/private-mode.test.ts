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
    expect(maskSecret("Example Bank •••• 0000", true)).toBe(MASKED_TEXT);
    expect(maskSecret("Example Bank", false)).toBe("Example Bank");
    expect(maskSecret(null, true)).toBeNull();
    expect(maskSecret("", true)).toBe("");
  });
});
