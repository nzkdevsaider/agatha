import { afterEach, describe, expect, test } from "bun:test";
import { cents } from "../../src/core/money";
import { CatalogService } from "../../src/services/catalog-service";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

let env: TestEnv | undefined;

afterEach(() => {
  env?.cleanup();
  env = undefined;
});

const smartFitIn = (cycleId: string, today: string) => {
  const summary = env?.queryService.getCycleSummary({
    payCycleId: cycleId as never,
    today: today as never,
  });
  const obligation = summary?.obligations.find((o) => o.templateId === "tpl-smartfit");
  if (!obligation) throw new Error(`Smart Fit missing in ${cycleId}`);
  return obligation;
};

describe("editing a template", () => {
  test("updates unpaid obligations of the current and future cycles only", () => {
    env = createTestEnv();
    const today = "2026-12-20";
    const past = smartFitIn("2026-11-Q15", today);
    const current = smartFitIn("2026-12-Q15", today);
    const paidFuture = smartFitIn("2027-01-Q15", today);
    const unpaidFuture = smartFitIn("2027-02-Q15", today);
    env.ledgerService.payObligation(paidFuture.id, {
      actualCents: paidFuture.expectedCents,
      paidOn: "2026-12-20",
      accountId: "acc-checking",
    });

    new CatalogService(
      env.handle,
      env.ledgerService,
      undefined,
      () => new Date("2026-12-20T15:00:00Z"),
    ).updateTemplate("tpl-smartfit", { expectedCents: 2999, dueDay: 18 });

    const reread = (cycleId: string) => smartFitIn(cycleId, today);
    expect(reread("2026-12-Q15")).toMatchObject({
      id: current.id,
      expectedCents: cents(2999),
      dueDate: "2026-12-18",
    });
    expect(reread("2027-02-Q15")).toMatchObject({
      id: unpaidFuture.id,
      expectedCents: cents(2999),
      dueDate: "2027-02-18",
    });
    expect(reread("2027-01-Q15")).toMatchObject({
      expectedCents: paidFuture.expectedCents,
      dueDate: paidFuture.dueDate,
    });
    expect(reread("2026-11-Q15")).toMatchObject({
      expectedCents: past.expectedCents,
      dueDate: past.dueDate,
    });
  });

  test("keeps a dismissed tentative movement dismissed", () => {
    env = createTestEnv();
    const current = smartFitIn("2026-12-Q15", "2026-12-20");
    new CatalogService(env.handle, env.ledgerService).dismissTentative(current.id);
    new CatalogService(
      env.handle,
      env.ledgerService,
      undefined,
      () => new Date("2026-12-20T15:00:00Z"),
    ).updateTemplate("tpl-smartfit", { expectedCents: 2999 });
    expect(smartFitIn("2026-12-Q15", "2026-12-20")).toMatchObject({
      expectedCents: cents(2999),
      tentativeDismissed: true,
    });
  });
});
