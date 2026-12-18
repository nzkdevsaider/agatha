import { describe, expect, test } from "bun:test";
import type { CivilDate, PayCycleId } from "../../src/core/calendar";
import { type LedgerEntryInput, computeNetWorthByCycle } from "../../src/core/ledger";
import { cents } from "../../src/core/money";

function entry(accountId: string, amount: number, payCycleId: string): LedgerEntryInput {
  return {
    id: `${accountId}-${payCycleId}-${amount}`,
    accountId,
    type: amount > 0 ? "Income" : "RealExpense",
    amountCents: cents(amount),
    occurredOn: "2026-11-01" as CivilDate,
    postedOn: "2026-11-01" as CivilDate,
    payCycleId: payCycleId as PayCycleId,
    transferGroupId: null,
  };
}

describe("computeNetWorthByCycle", () => {
  test("net worth at each cycle close is cash minus card debt from entries up to that cycle", () => {
    const accounts = [
      { id: "checking", type: "Checking", openingBalanceCents: cents(10000) },
      { id: "savings", type: "Savings", openingBalanceCents: cents(5000) },
      { id: "card", type: "CreditCard", openingBalanceCents: cents(0) },
    ];
    const entries = [
      entry("checking", 50000, "2026-11-Q15"),
      entry("card", -3000, "2026-11-Q15"),
      entry("checking", -20000, "2026-11-Q30"),
      entry("card", 5000, "2026-11-Q30"),
      entry("checking", 99999, "2026-12-Q15"),
    ];

    expect(
      computeNetWorthByCycle(accounts, entries, ["2026-11-Q15", "2026-11-Q30"] as PayCycleId[]),
    ).toEqual([
      { payCycleId: "2026-11-Q15" as PayCycleId, netWorthCents: cents(62000) },
      { payCycleId: "2026-11-Q30" as PayCycleId, netWorthCents: cents(45000) },
    ]);
  });
});
