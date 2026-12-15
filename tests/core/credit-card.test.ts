import { describe, expect, test } from "bun:test";
import {
  computeCreditCardCycleInfo,
  computeReconciliationDelta,
  estimateMonthlyInterestCents,
} from "../../src/core/credit-card";
import { buildRollingForecast, detectLeaks } from "../../src/core/leaks";
import { assertLedgerInvariants } from "../../src/core/ledger";
import { cents, sumCents } from "../../src/core/money";

describe("credit card 18th-17th cycle, 2% monthly interest, and reconciliation", () => {
  test("maps 18th-17th transactions to statement closing 17th due 15th of following month", () => {
    const info = computeCreditCardCycleInfo({
      today: "2026-12-14",
      closingDay: 17,
      dueDay: 15,
      payDayOfMonth: 15,
      warningLeadDays: 3,
    });
    expect(info.currentStatementStart).toBe("2026-11-18");
    expect(info.currentStatementClose).toBe("2026-12-17");
    expect(info.nextPaymentDueDate).toBe("2026-12-15");
    expect(info.sameDayPaydayCollision).toBe(true);
    expect(info.settlementWarningActive).toBe(true);

    // Date after closing day (Dec 20) rolls into Jan 17 statement due Jan 15
    const afterClose = computeCreditCardCycleInfo({
      today: "2026-12-20",
      closingDay: 17,
      dueDay: 15,
      payDayOfMonth: 15,
    });
    expect(afterClose.currentStatementStart).toBe("2026-12-18");
    expect(afterClose.currentStatementClose).toBe("2027-01-17");
    expect(afterClose.nextPaymentDueDate).toBe("2027-01-15");
  });

  test("estimates 2% monthly interest (200 bps) and reconciliation delta", () => {
    expect(estimateMonthlyInterestCents(cents(91232), 200)).toBe(cents(1825));
    expect(estimateMonthlyInterestCents(cents(0), 200)).toBe(cents(0));

    const delta = computeReconciliationDelta(cents(93057), cents(93300));
    expect(delta).toBe(cents(243));
    expect(sumCents([cents(100), cents(200), cents(300)])).toBe(cents(600));
  });
});

describe("deterministic leak detection, rolling forecast, and ledger invariants", () => {
  test("flags overspent Free Cash, positive statement delta, bill creep, and missing receipts", () => {
    const leaks = detectLeaks({
      freeCashCents: cents(-500),
      statementDeltaCents: cents(243),
      obligations: [
        {
          id: "ob-elec",
          name: "Electricity",
          expectedCents: cents(750),
          actualCents: cents(910),
          status: "PaidUnverified",
          hasReceipt: false,
        },
      ],
    });

    expect(leaks.map((l) => l.code)).toEqual([
      "FREE_CASH_OVERSPENT",
      "STATEMENT_VARIANCE",
      "BILL_CREEP",
      "MISSING_RECEIPT",
    ]);
  });

  test("builds rolling 2-cycle forecast and validates transfer ledger invariants", () => {
    const forecast = buildRollingForecast({
      startCycleId: "2026-12-Q15",
      cyclesCount: 2,
      today: "2026-12-15",
      expectedNetIncomePerCycleCents: cents(53400),
      templates: [
        {
          id: "tpl-h",
          name: "Household",
          type: "RealExpense",
          category: "Household",
          expectedCents: cents(31000),
          assignedCycle: "Q15",
          dueDay: 15,
          validFrom: "2026-01-01",
          validTo: null,
          cadence: "semi_monthly",
          dueMonth: null,
          isActive: true,
        },
      ],
    });
    expect(forecast).toHaveLength(2);
    expect(forecast[0]?.projectedFreeCashCents).toBe(cents(22400));
    expect(forecast[1]?.projectedFreeCashCents).toBe(cents(53400));

    expect(() =>
      assertLedgerInvariants([
        {
          id: "t1",
          accountId: "acc-checking",
          type: "Transfer",
          amountCents: cents(-4000),
          occurredOn: "2026-12-15",
          postedOn: "2026-12-15",
          payCycleId: "2026-12-Q15",
          transferGroupId: "g1",
        },
      ]),
    ).toThrow();
  });
});
