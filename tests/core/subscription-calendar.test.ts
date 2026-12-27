import { describe, expect, test } from "bun:test";
import {
  type CalendarSubscription,
  calendarGrid,
  monthCharges,
  shiftMonth,
} from "../../src/core/subscription-calendar";

const base: CalendarSubscription = {
  id: "sub-a",
  templateId: "tpl-a",
  name: "A",
  expectedCents: 1000,
  cadence: "monthly",
  dueMonth: null,
  assignedCycle: "Q15",
  dueDay: 20,
  isActive: true,
};

const charges = (
  year: number,
  month: number,
  subscription: Partial<CalendarSubscription> = {},
  obligations: Parameters<typeof monthCharges>[0]["obligations"] = [],
) =>
  monthCharges({
    year,
    month,
    subscriptions: [{ ...base, ...subscription }],
    obligations,
    today: "2026-12-26",
  });

const dates = (result: ReturnType<typeof monthCharges>) => result.map((item) => item.date);

describe("monthCharges", () => {
  test("projects a future month", () => {
    expect(charges(2027, 1)).toEqual([
      { date: "2027-01-20", subscriptionId: "sub-a", amountCents: 1000, paid: false },
    ]);
  });

  test("a Q30 day before the 15th lands in the following month, across the year", () => {
    expect(dates(charges(2027, 1, { assignedCycle: "Q30", dueDay: 5 }))).toEqual(["2027-01-05"]);
  });

  test("day 31 is clamped to the end of February", () => {
    expect(dates(charges(2027, 2, { assignedCycle: "Q30", dueDay: 31 }))).toEqual(["2027-02-28"]);
  });

  test("a yearly subscription only shows in its month", () => {
    const annual = { cadence: "annual", dueMonth: 3 } as const;
    expect(dates(charges(2027, 3, annual))).toEqual(["2027-03-20"]);
    expect(charges(2027, 4, annual)).toEqual([]);
  });

  test("an inactive subscription is not projected", () => {
    expect(charges(2027, 1, { isActive: false })).toEqual([]);
  });

  test("a past month only shows what the history holds", () => {
    expect(charges(2026, 11)).toEqual([]);
  });

  test("a recorded obligation replaces the projection and reports it paid", () => {
    const paid = {
      templateId: "tpl-a",
      payCycleId: "2026-12-Q15",
      dueDate: "2026-12-20",
      expectedCents: 1000,
      actualCents: 1100,
      transactionId: "txn-1",
      status: "PaidUnverified" as const,
    };
    expect(charges(2026, 12, {}, [paid])).toEqual([
      { date: "2026-12-20", subscriptionId: "sub-a", amountCents: 1100, paid: true },
    ]);
  });
});

describe("calendar month helpers", () => {
  test("the grid holds whole weeks starting on Monday", () => {
    const grid = calendarGrid(2026, 12);
    expect(grid[0]).toBe("2026-11-30");
    expect(grid.at(-1)).toBe("2027-01-03");
    expect(grid).toHaveLength(35);
  });

  test("shiftMonth crosses years", () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
  });
});
