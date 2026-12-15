import { describe, expect, test } from "bun:test";
import {
  formatCivilDate,
  getCycleDateWindow,
  getPayCycleForDate,
  getRemainingDaysInCycle,
  nextPayCycle,
  parsePayCycleId,
  resolveEffectiveDepositDate,
} from "../../src/core/calendar";
import {
  addCents,
  allocateEvenly,
  cents,
  formatUsd,
  multiplyBps,
  subCents,
} from "../../src/core/money";

describe("money arithmetic (integer cents)", () => {
  test("adds and subtracts recurring Panama amounts without float drift", () => {
    const q15Outflows = [
      cents(31000),
      cents(4000),
      cents(3000),
      cents(2888),
      cents(1396),
      cents(750),
    ].reduce((acc, item) => addCents(acc, item), cents(0));

    expect(q15Outflows).toBe(cents(43034));
    expect(subCents(cents(53400), q15Outflows)).toBe(cents(10366));
    expect(formatUsd(cents(10366))).toBe("$103.66");
  });

  test("rejects non-integer cents", () => {
    expect(() => cents(10.5)).toThrow();
  });

  test("multiplies basis points with HALF_UP rounding", () => {
    // $912.32 * 2% (200 bps) = $18.2464 -> 1825 cents
    expect(multiplyBps(cents(91232), 200)).toBe(cents(1825));
  });

  test("allocates evenly with remainder assigned to first buckets", () => {
    expect(allocateEvenly(cents(100), 3)).toEqual([cents(34), cents(33), cents(33)]);
  });
});

describe("Panama semi-monthly calendar", () => {
  test("converts evening UTC timestamps to America/Panama (UTC-5) civil dates", () => {
    // 2026-12-16T01:30:00Z is 2026-12-15 20:30 in Panama (UTC-5)
    const utcDate = new Date("2026-12-16T01:30:00.000Z");
    expect(formatCivilDate(utcDate)).toBe("2026-12-15");
  });

  test("clamps February Q30 payday to Feb 28 (non-leap) and Feb 29 (leap)", () => {
    expect(getCycleDateWindow("2026-02-Q30")).toEqual({
      payCycleId: "2026-02-Q30",
      payDay: "2026-02-28",
      startDate: "2026-02-28",
      endDate: "2026-03-14",
      totalDays: 15,
    });
    expect(getCycleDateWindow("2028-02-Q30")).toEqual({
      payCycleId: "2028-02-Q30",
      payDay: "2028-02-29",
      startDate: "2028-02-29",
      endDate: "2028-03-14",
      totalDays: 15,
    });
  });

  test("computes dynamic remaining days in cycle across 31-day months", () => {
    // 2026-12-Q15 runs Dec 15..Dec 29 (15 days)
    expect(getRemainingDaysInCycle("2026-12-Q15", "2026-12-15")).toBe(15);
    expect(getRemainingDaysInCycle("2026-12-Q15", "2026-12-29")).toBe(1);
    // 2026-12-Q30 runs Dec 30..Jan 14 (16 days)
    expect(getCycleDateWindow("2026-12-Q30").totalDays).toBe(16);
    expect(getRemainingDaysInCycle("2026-12-Q30", "2027-01-03")).toBe(12);
  });

  test("maps civil dates to semi-monthly payCycleId and iterates cycles", () => {
    expect(getPayCycleForDate("2026-12-15")).toBe("2026-12-Q15");
    expect(getPayCycleForDate("2026-12-20")).toBe("2026-12-Q15");
    expect(getPayCycleForDate("2026-12-30")).toBe("2026-12-Q30");
    expect(getPayCycleForDate("2027-01-03")).toBe("2026-12-Q30");
    expect(nextPayCycle("2026-12-Q15")).toBe("2026-12-Q30");
    expect(nextPayCycle("2026-12-Q30")).toBe("2027-01-Q15");
    expect(parsePayCycleId("2026-12-Q15")).toEqual({ year: 2026, month: 12, half: "Q15" });
  });

  test("shifts weekend payday to preceding Friday", () => {
    // 2026-11-15 is a Sunday -> Friday 2026-11-13
    expect(resolveEffectiveDepositDate("2026-11-15")).toBe("2026-11-13");
  });
});
