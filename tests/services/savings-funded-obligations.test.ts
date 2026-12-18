import { afterEach, describe, expect, test } from "bun:test";
import { cents } from "../../src/core/money";
import { CatalogService } from "../../src/services/catalog-service";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

let env: TestEnv | undefined;

afterEach(() => {
  env?.cleanup();
  env = undefined;
});

const today = "2026-12-15";

function snapshot(current: TestEnv) {
  const cycle = current.queryService.getCycleSummary({
    payCycleId: "2026-12-Q15" as never,
    today: today as never,
  });
  const [forecast] = current.queryService.getProjection({
    startCycleId: "2026-12-Q15" as never,
    cyclesCount: 1,
    today: today as never,
  }).rows;
  const smartFit = cycle.obligations.find((o) => o.templateId === "tpl-smartfit");
  if (!smartFit || !forecast) throw new Error("Smart Fit or forecast missing");
  return { summary: cycle.summary, forecast, smartFit };
}

function catalog(current: TestEnv) {
  return new CatalogService(
    current.handle,
    current.ledgerService,
    undefined,
    () => new Date("2026-12-15T15:00:00Z"),
  );
}

describe("an obligation paid from a savings account", () => {
  test("leaves free cash and the forecast's free cash untouched", () => {
    env = createTestEnv();
    const before = snapshot(env);
    expect(before.smartFit.fundedSeparately).toBe(false);

    catalog(env).updateTemplate("tpl-smartfit", { accountId: "acc-savings" });
    const after = snapshot(env);

    const amount = before.smartFit.expectedCents;
    expect(after.smartFit).toMatchObject({ accountId: "acc-savings", fundedSeparately: true });
    expect(after.summary.totalCommittedCents).toBe(before.summary.totalCommittedCents);
    expect(after.summary.unpaidCommittedCents).toBe(
      cents(before.summary.unpaidCommittedCents - amount),
    );
    expect(after.summary.freeCashCents).toBe(cents(before.summary.freeCashCents + amount));
    expect(after.forecast.expectedCommittedCents).toBe(
      cents(before.forecast.expectedCommittedCents - amount),
    );
    expect(after.forecast.projectedFreeCashCents).toBe(
      cents(before.forecast.projectedFreeCashCents + amount),
    );
  });

  test("moves back into free cash when the template is paid from checking again", () => {
    env = createTestEnv();
    const before = snapshot(env);
    catalog(env).updateTemplate("tpl-smartfit", { accountId: "acc-savings" });
    catalog(env).updateTemplate("tpl-smartfit", { accountId: "acc-checking" });
    expect(snapshot(env).summary.freeCashCents).toBe(before.summary.freeCashCents);
  });

  test("rejects a paying account that does not exist", () => {
    env = createTestEnv();
    expect(() =>
      catalog(env as TestEnv).updateTemplate("tpl-smartfit", { accountId: "acc-nope" }),
    ).toThrow("LINKED_ACCOUNT_NOT_FOUND");
  });
});
