import { describe, expect, test } from "bun:test";
import {
  type RecurringTemplateInput,
  computeCycleSummary,
  materializeCycleObligations,
} from "../../src/core/cycles";
import { buildRollingForecast } from "../../src/core/leaks";
import { cents } from "../../src/core/money";

function template(
  id: string,
  expectedCents: number,
  fundedSeparately?: boolean,
): RecurringTemplateInput {
  return {
    id,
    name: id,
    type: "RealExpense",
    category: "Hogar",
    expectedCents: cents(expectedCents),
    assignedCycle: "Q30",
    dueDay: 30,
    validFrom: "2026-01-01",
    validTo: null,
    cadence: "monthly",
    dueMonth: null,
    isActive: true,
    ...(fundedSeparately === undefined ? {} : { fundedSeparately }),
  };
}

const templates = [template("house", 31000, true), template("google-one", 499)];

describe("obligations paid from a savings account", () => {
  test("stay committed but do not reduce free cash", () => {
    const summary = computeCycleSummary({
      payCycleId: "2026-12-Q30",
      today: "2026-12-30",
      checkingBalanceCents: cents(50000),
      obligations: materializeCycleObligations(templates, "2026-12-Q30", "2026-12-30"),
      quarantinedCents: cents(0),
      discretionarySpentCents: cents(0),
    });
    expect(summary.totalCommittedCents).toBe(cents(31499));
    expect(summary.unpaidCommittedCents).toBe(cents(499));
    expect(summary.freeCashCents).toBe(cents(49501));
  });

  test("still reduce free cash when paid from checking", () => {
    const summary = computeCycleSummary({
      payCycleId: "2026-12-Q30",
      today: "2026-12-30",
      checkingBalanceCents: cents(50000),
      obligations: materializeCycleObligations(
        [template("house", 31000), template("google-one", 499)],
        "2026-12-Q30",
        "2026-12-30",
      ),
      quarantinedCents: cents(0),
      discretionarySpentCents: cents(0),
    });
    expect(summary.unpaidCommittedCents).toBe(cents(31499));
    expect(summary.freeCashCents).toBe(cents(18501));
  });

  test("are left out of the forecast's committed and projected free cash", () => {
    const [row] = buildRollingForecast({
      startCycleId: "2026-12-Q30",
      cyclesCount: 1,
      today: "2026-12-16",
      expectedNetIncomePerCycleCents: cents(53400),
      templates,
    });
    expect(row?.expectedCommittedCents).toBe(cents(499));
    expect(row?.projectedFreeCashCents).toBe(cents(52901));
    expect(row?.obligationCount).toBe(2);
  });
});
