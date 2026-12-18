import { describe, expect, test } from "bun:test";
import { assessSpending } from "../../src/core/cycles";
import { cents } from "../../src/core/money";

describe("assessSpending", () => {
  test("reports free cash and the recomputed daily allowance after the purchase", () => {
    expect(
      assessSpending({ freeCashCents: cents(38597), remainingDays: 14, amountCents: cents(13000) }),
    ).toEqual({
      amountCents: cents(13000),
      freeCashBeforeCents: cents(38597),
      freeCashAfterCents: cents(25597),
      dailyAllowanceBeforeCents: cents(2757),
      dailyAllowanceAfterCents: cents(1828),
      fitsInFreeCash: true,
    });
  });

  test("flags a purchase larger than free cash", () => {
    const result = assessSpending({
      freeCashCents: cents(5000),
      remainingDays: 2,
      amountCents: cents(8000),
    });
    expect(result.fitsInFreeCash).toBe(false);
    expect(result.freeCashAfterCents).toBe(cents(-3000));
    expect(result.dailyAllowanceAfterCents).toBe(cents(-1500));
  });

  test("returns a zero daily allowance when the cycle has no days left", () => {
    const result = assessSpending({
      freeCashCents: cents(5000),
      remainingDays: 0,
      amountCents: cents(100),
    });
    expect(result.dailyAllowanceAfterCents).toBe(cents(0));
  });
});
