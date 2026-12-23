import { describe, expect, test } from "bun:test";
import { findDuplicates, withoutReversed } from "../../src/core/duplicates";

const movement = (occurredOn: string, amountCents = -650, accountId = "acc-checking") => ({
  accountId,
  amountCents,
  occurredOn,
  description: "Coffee",
});

describe("duplicate movements", () => {
  test("matches the same account and amount within two days", () => {
    const { fresh, duplicates } = findDuplicates(
      [movement("2026-12-21")],
      [movement("2026-12-19")],
    );
    expect(fresh).toEqual([]);
    expect(duplicates.map((d) => d.match.occurredOn)).toEqual(["2026-12-19"]);
  });

  test("keeps movements further apart, on another account or in the other direction", () => {
    const candidates = [movement("2026-12-21")];
    for (const existing of [
      movement("2026-12-18"),
      movement("2026-12-21", -650, "acc-savings"),
      movement("2026-12-21", 650),
    ]) {
      expect(findDuplicates(candidates, [existing]).fresh).toEqual(candidates);
    }
  });

  test("an existing movement absorbs only one candidate, preferring the closest date", () => {
    const { fresh, duplicates } = findDuplicates(
      [movement("2026-12-20"), movement("2026-12-21")],
      [movement("2026-12-21")],
    );
    expect(duplicates.map((d) => d.candidate.occurredOn)).toEqual(["2026-12-21"]);
    expect(fresh.map((c) => c.occurredOn)).toEqual(["2026-12-20"]);
  });

  test("a reversed movement does not count as registered", () => {
    const original = { ...movement("2026-12-20"), type: "RealExpense" };
    const reversal = {
      ...movement("2026-12-21", 650),
      description: "Payment reversal: Coffee",
      type: "ReconciliationAdjustment",
    };
    expect(withoutReversed([original, reversal])).toEqual([]);
    expect(withoutReversed([original])).toEqual([original]);
  });

  test("pairs as many candidates as possible", () => {
    const { fresh } = findDuplicates(
      [movement("2026-12-21"), movement("2026-12-23")],
      [movement("2026-12-22"), movement("2026-12-20")],
    );
    expect(fresh).toEqual([]);
  });

  test("a reversal only cancels a movement of its own pay cycle", () => {
    const later = { ...movement("2026-12-20"), type: "RealExpense", payCycleId: "2026-12-Q30" };
    const reversal = {
      ...movement("2026-12-21", 650),
      description: "Payment reversal: Coffee",
      type: "ReconciliationAdjustment",
      payCycleId: "2026-12-Q15",
    };
    expect(withoutReversed([later, reversal])).toEqual([later]);
  });
});
