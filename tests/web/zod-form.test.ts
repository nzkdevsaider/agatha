import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { fieldErrorsOf, fv } from "../../src/web/lib/zod-form";

describe("zod form helpers", () => {
  const schema = z.object({
    name: fv.text(10),
    note: fv.optionalText(5),
    amount: fv.money(),
    day: fv.integer(1, 31),
    accountId: fv.choice(),
  });

  test("keeps the first message per field", () => {
    const result = schema.safeParse({
      name: "",
      note: "toolong",
      amount: "",
      day: "",
      accountId: "",
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(fieldErrorsOf(result.error)).toEqual({
      name: "validation.required",
      note: "validation.tooLong",
      amount: "validation.required",
      day: "validation.required",
      accountId: "validation.choose",
    });
  });

  test("parses valid input into typed values", () => {
    expect(
      schema.parse({ name: " Rey ", note: "", amount: "12.5", day: "15", accountId: "acc-1" }),
    ).toEqual({ name: "Rey", note: "", amount: 1250, day: 15, accountId: "acc-1" });
  });

  test("rejects malformed money and out of range integers", () => {
    const result = schema.safeParse({
      name: "Rey",
      note: "",
      amount: "12.345",
      day: "40",
      accountId: "acc-1",
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(fieldErrorsOf(result.error)).toEqual({
      amount: "validation.money",
      day: "validation.range",
    });
  });

  test("money accepts negatives only when allowed", () => {
    expect(fv.money().safeParse("-5").success).toBe(false);
    expect(fv.money({ allowNegative: true }).parse("-5")).toBe(-500);
    expect(fv.money({ allowZero: false }).safeParse("0").success).toBe(false);
  });
});
