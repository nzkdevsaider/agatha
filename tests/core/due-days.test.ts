import { describe, expect, test } from "bun:test";
import { allowedDueDays, resolveDueDateInCycle } from "../../src/core/cycles";

describe("allowedDueDays", () => {
  test("Q15 allows payday through the 31st", () => {
    const days = allowedDueDays("Q15");
    expect(days).toHaveLength(17);
    expect(days[0]).toBe(15);
    expect(days.at(-1)).toBe(31);
    expect(days).not.toContain(14);
  });

  test("Q30 allows 30, 31 and then 1 through 14", () => {
    expect(allowedDueDays("Q30")).toEqual([30, 31, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  });

  test("Q30 rejects the days in the middle of the month", () => {
    const days = allowedDueDays("Q30");
    expect(days).not.toContain(15);
    expect(days).not.toContain(29);
  });
});

describe("resolveDueDateInCycle agrees with the allowed days", () => {
  test("Q15 due days land in the cycle month, clamped to its last day", () => {
    expect(resolveDueDateInCycle("2026-12-Q15", 15)).toBe("2026-12-15");
    expect(resolveDueDateInCycle("2026-12-Q15", 31)).toBe("2026-12-31");
    expect(resolveDueDateInCycle("2026-02-Q15", 31)).toBe("2026-02-28");
    expect(resolveDueDateInCycle("2028-02-Q15", 31)).toBe("2028-02-29");
  });

  test("Q30 payday and late days stay in the cycle month, clamped", () => {
    expect(resolveDueDateInCycle("2026-12-Q30", 30)).toBe("2026-12-30");
    expect(resolveDueDateInCycle("2026-12-Q30", 31)).toBe("2026-12-31");
    expect(resolveDueDateInCycle("2026-02-Q30", 30)).toBe("2026-02-28");
  });

  test("Q30 days 1 to 14 fall in the next month", () => {
    expect(resolveDueDateInCycle("2026-12-Q30", 14)).toBe("2027-01-14");
    expect(resolveDueDateInCycle("2026-12-Q30", 1)).toBe("2027-01-01");
    expect(resolveDueDateInCycle("2026-01-Q30", 5)).toBe("2026-02-05");
  });

  test("every allowed day resolves inside or right after its cycle window", () => {
    for (const half of ["Q15", "Q30"] as const) {
      for (const day of allowedDueDays(half)) {
        const date = resolveDueDateInCycle(`2026-12-${half}`, day);
        expect(date >= "2026-12-15").toBe(true);
        expect(date <= "2027-01-14").toBe(true);
      }
    }
  });
});
