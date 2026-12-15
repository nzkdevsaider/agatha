import { describe, expect, test } from "bun:test";
import {
  type RecurringTemplateInput,
  computeCarryoverAllocation,
  computeCycleSummary,
  evaluateObligationDeadline,
  materializeCycleObligations,
} from "../../src/core/cycles";
import {
  type LedgerEntryInput,
  computeAccountBalances,
  validateTransferLegs,
} from "../../src/core/ledger";
import { cents } from "../../src/core/money";

const BASELINE_TEMPLATES: RecurringTemplateInput[] = [
  {
    id: "tpl-household-q15",
    name: "Household Contribution (Q15)",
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
  {
    id: "tpl-savings-q15",
    name: "Savings Transfer (Q15)",
    type: "Transfer",
    category: "Savings",
    expectedCents: cents(4000),
    assignedCycle: "Q15",
    dueDay: 15,
    validFrom: "2026-01-01",
    validTo: null,
    cadence: "semi_monthly",
    dueMonth: null,
    isActive: true,
  },
  {
    id: "tpl-cc-q15",
    name: "Credit Card Payment (Q15)",
    type: "Transfer",
    category: "Debt",
    expectedCents: cents(3000),
    assignedCycle: "Q15",
    dueDay: 15,
    validFrom: "2026-01-01",
    validTo: null,
    cadence: "semi_monthly",
    dueMonth: null,
    isActive: true,
  },
  {
    id: "tpl-gym",
    name: "Smart Fit",
    type: "RealExpense",
    category: "Health",
    expectedCents: cents(2888),
    assignedCycle: "Q15",
    dueDay: 20,
    validFrom: "2026-01-01",
    validTo: null,
    cadence: "monthly",
    dueMonth: null,
    isActive: true,
  },
  {
    id: "tpl-internet",
    name: "Internet Service",
    type: "RealExpense",
    category: "Utilities",
    expectedCents: cents(1396),
    assignedCycle: "Q15",
    dueDay: 18,
    validFrom: "2026-01-01",
    validTo: null,
    cadence: "monthly",
    dueMonth: null,
    isActive: true,
  },
  {
    id: "tpl-electricity",
    name: "Electricity",
    type: "RealExpense",
    category: "Utilities",
    expectedCents: cents(750),
    assignedCycle: "Q15",
    dueDay: 18,
    validFrom: "2026-01-01",
    validTo: null,
    cadence: "monthly",
    dueMonth: null,
    isActive: true,
  },
  {
    id: "tpl-household-q30",
    name: "Household Contribution (Q30)",
    type: "RealExpense",
    category: "Household",
    expectedCents: cents(31000),
    assignedCycle: "Q30",
    dueDay: 30,
    validFrom: "2026-01-01",
    validTo: null,
    cadence: "semi_monthly",
    dueMonth: null,
    isActive: true,
  },
  {
    id: "tpl-savings-q30",
    name: "Savings Transfer (Q30)",
    type: "Transfer",
    category: "Savings",
    expectedCents: cents(4000),
    assignedCycle: "Q30",
    dueDay: 30,
    validFrom: "2026-01-01",
    validTo: null,
    cadence: "semi_monthly",
    dueMonth: null,
    isActive: true,
  },
  {
    id: "tpl-cc-q30",
    name: "Credit Card Payment (Q30)",
    type: "Transfer",
    category: "Debt",
    expectedCents: cents(3000),
    assignedCycle: "Q30",
    dueDay: 30,
    validFrom: "2026-01-01",
    validTo: null,
    cadence: "semi_monthly",
    dueMonth: null,
    isActive: true,
  },
  {
    id: "tpl-ai",
    name: "AI Tool Subscription",
    type: "RealExpense",
    category: "Subscriptions",
    expectedCents: cents(849),
    assignedCycle: "Q30",
    dueDay: 30,
    validFrom: "2026-01-01",
    validTo: null,
    cadence: "monthly",
    dueMonth: null,
    isActive: true,
  },
  {
    id: "tpl-debit-annual",
    name: "Debit Annual Membership",
    type: "RealExpense",
    category: "BankFees",
    expectedCents: cents(3200),
    assignedCycle: "Q15",
    dueDay: 15,
    validFrom: "2026-01-01",
    validTo: null,
    cadence: "annual",
    dueMonth: 10,
    isActive: true,
  },
];

describe("semi-monthly cycle math and Dec 15 carryover quarantine", () => {
  test("computes Q15 ($430.34 -> $103.66 Free Cash) and Q30 ($388.49 -> $145.51 Free Cash)", () => {
    const q15Obligations = materializeCycleObligations(
      BASELINE_TEMPLATES,
      "2026-11-Q15",
      "2026-11-15",
    );
    const q15Summary = computeCycleSummary({
      payCycleId: "2026-11-Q15",
      today: "2026-11-15",
      checkingBalanceCents: cents(53400),
      obligations: q15Obligations,
      quarantinedCents: cents(0),
      discretionarySpentCents: cents(0),
    });
    expect(q15Summary.totalCommittedCents).toBe(cents(43034));
    expect(q15Summary.freeCashCents).toBe(cents(10366));
    expect(q15Summary.dailyAllowanceCents).toBe(cents(691));

    const q30Obligations = materializeCycleObligations(
      BASELINE_TEMPLATES,
      "2026-11-Q30",
      "2026-11-30",
    );
    const q30Summary = computeCycleSummary({
      payCycleId: "2026-11-Q30",
      today: "2026-11-30",
      checkingBalanceCents: cents(53400),
      obligations: q30Obligations,
      quarantinedCents: cents(0),
      discretionarySpentCents: cents(0),
    });
    expect(q30Summary.totalCommittedCents).toBe(cents(38849));
    expect(q30Summary.freeCashCents).toBe(cents(14551));
  });

  test("includes annual October $32.00 debit membership only in October", () => {
    const oct = materializeCycleObligations(BASELINE_TEMPLATES, "2026-10-Q15", "2026-10-15");
    const nov = materializeCycleObligations(BASELINE_TEMPLATES, "2026-11-Q15", "2026-11-15");
    expect(oct.some((o) => o.templateId === "tpl-debit-annual")).toBe(true);
    expect(nov.some((o) => o.templateId === "tpl-debit-annual")).toBe(false);
  });

  test("quarantines $534.00 for Dec 30 and isolates Decimo surplus on Dec 15", () => {
    const alloc = computeCarryoverAllocation({
      payCycleId: "2026-12-Q15",
      today: "2026-12-15",
      actualDepositCents: cents(142800),
      expectedCurrentCycleNetCents: cents(53400),
      expectedNextCycleReserveCents: cents(53400),
      releaseDate: "2026-12-30",
    });

    expect(alloc.currentCycleFundingCents).toBe(cents(53400));
    expect(alloc.quarantinedReserveCents).toBe(cents(53400));
    expect(alloc.surplusCents).toBe(cents(36000));
    expect(alloc.isLocked).toBe(true);
    expect(alloc.shortfallCents).toBe(cents(0));

    // Released on Dec 30
    const released = computeCarryoverAllocation({
      payCycleId: "2026-12-Q15",
      today: "2026-12-30",
      actualDepositCents: cents(142800),
      expectedCurrentCycleNetCents: cents(53400),
      expectedNextCycleReserveCents: cents(53400),
      releaseDate: "2026-12-30",
    });
    expect(released.isLocked).toBe(false);
    expect(released.quarantinedReserveCents).toBe(cents(0));
  });

  test("handles deposit shortfall without negative surplus", () => {
    const shortfall = computeCarryoverAllocation({
      payCycleId: "2026-12-Q15",
      today: "2026-12-15",
      actualDepositCents: cents(90000),
      expectedCurrentCycleNetCents: cents(53400),
      expectedNextCycleReserveCents: cents(53400),
      releaseDate: "2026-12-30",
    });
    expect(shortfall.surplusCents).toBe(cents(0));
    expect(shortfall.shortfallCents).toBe(cents(16800));
  });

  test("enforces zero-sum transfer legs and computes physical balances", () => {
    expect(() =>
      validateTransferLegs([
        { accountId: "checking", amountCents: cents(-4000) },
        { accountId: "savings", amountCents: cents(3500) },
      ]),
    ).toThrow();

    const entries: LedgerEntryInput[] = [
      {
        id: "1",
        accountId: "checking",
        type: "Income",
        amountCents: cents(53400),
        occurredOn: "2026-12-15",
        postedOn: "2026-12-15",
        payCycleId: "2026-12-Q15",
        transferGroupId: null,
      },
      {
        id: "2",
        accountId: "checking",
        type: "Transfer",
        amountCents: cents(-4000),
        occurredOn: "2026-12-15",
        postedOn: "2026-12-15",
        payCycleId: "2026-12-Q15",
        transferGroupId: "grp-1",
      },
      {
        id: "3",
        accountId: "savings",
        type: "Transfer",
        amountCents: cents(4000),
        occurredOn: "2026-12-15",
        postedOn: "2026-12-15",
        payCycleId: "2026-12-Q15",
        transferGroupId: "grp-1",
      },
    ];
    const balances = computeAccountBalances(
      { checking: cents(0), savings: cents(2000), cc: cents(-91232) },
      entries,
    );
    expect(balances.checking).toBe(cents(49400));
    expect(balances.savings).toBe(cents(6000));
  });

  test("enforces 23:59:59 civil-date cutoff, maxGraceDays countdown (including 0 days left), and Free Cash deduction", () => {
    // Same day (until 23:59:59) is Due, never Overdue
    expect(
      evaluateObligationDeadline({
        dueDate: "2026-12-20",
        maxGraceDays: 3,
        today: "2026-12-20",
        isPaid: false,
        hasReceipt: false,
      }),
    ).toEqual({ status: "Due", graceDaysRemaining: null });

    // maxGraceDays = 0 transitions directly to Overdue on dueDate + 1
    expect(
      evaluateObligationDeadline({
        dueDate: "2026-12-20",
        maxGraceDays: 0,
        today: "2026-12-21",
        isPaid: false,
        hasReceipt: false,
      }),
    ).toEqual({ status: "Overdue", graceDaysRemaining: null });

    // maxGraceDays = 3 -> days 1, 2, 3 past due yield 2, 1, 0 days left -> Overdue on day 4
    expect(
      evaluateObligationDeadline({
        dueDate: "2026-12-20",
        maxGraceDays: 3,
        today: "2026-12-21",
        isPaid: false,
        hasReceipt: false,
      }),
    ).toEqual({ status: "GracePeriod", graceDaysRemaining: 2 });

    expect(
      evaluateObligationDeadline({
        dueDate: "2026-12-20",
        maxGraceDays: 3,
        today: "2026-12-22",
        isPaid: false,
        hasReceipt: false,
      }),
    ).toEqual({ status: "GracePeriod", graceDaysRemaining: 1 });

    expect(
      evaluateObligationDeadline({
        dueDate: "2026-12-20",
        maxGraceDays: 3,
        today: "2026-12-23",
        isPaid: false,
        hasReceipt: false,
      }),
    ).toEqual({ status: "GracePeriod", graceDaysRemaining: 0 });

    expect(
      evaluateObligationDeadline({
        dueDate: "2026-12-20",
        maxGraceDays: 3,
        today: "2026-12-24",
        isPaid: false,
        hasReceipt: false,
      }),
    ).toEqual({ status: "Overdue", graceDaysRemaining: null });

    // computeCycleSummary must include GracePeriod, Overdue, and priorCycleUnpaidCents
    const smartFitBase = BASELINE_TEMPLATES.find((t) => t.id === "tpl-gym");
    const internetBase = BASELINE_TEMPLATES.find((t) => t.id === "tpl-internet");
    if (!smartFitBase || !internetBase) {
      throw new Error("Missing baseline templates");
    }
    const templatesWithGrace: RecurringTemplateInput[] = [
      { ...smartFitBase, maxGraceDays: 3 }, // Smart Fit $28.88 due Dec 20
      { ...internetBase, maxGraceDays: 0 }, // Internet $13.96 due Dec 18
    ];
    const obs = materializeCycleObligations(templatesWithGrace, "2026-12-Q15", "2026-12-22");
    expect(obs[0]?.status).toBe("GracePeriod");
    expect(obs[0]?.graceDaysRemaining).toBe(1);
    expect(obs[1]?.status).toBe("Overdue");

    const summary = computeCycleSummary({
      payCycleId: "2026-12-Q15",
      today: "2026-12-22",
      checkingBalanceCents: cents(10000),
      obligations: obs,
      quarantinedCents: cents(0),
      discretionarySpentCents: cents(0),
      priorCycleUnpaidCents: cents(1000),
    });
    expect(summary.unpaidCommittedCents).toBe(cents(2888 + 1396));
    expect(summary.priorCycleUnpaidCents).toBe(cents(1000));
    expect(summary.freeCashCents).toBe(cents(10000 - 2888 - 1396 - 1000));
  });
});
