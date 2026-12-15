import { afterEach, describe, expect, test } from "bun:test";
import { computeCreditCardCycleInfo } from "../../src/core/credit-card";
import { DomainError } from "../../src/core/errors";
import { cents } from "../../src/core/money";
import { parseOfx } from "../../src/core/ofx";
import { CatalogService } from "../../src/services/catalog-service";
import { QueryProjectionService } from "../../src/services/query-projection-service";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

let env: TestEnv | undefined;

afterEach(() => {
  env?.cleanup();
  env = undefined;
});

describe("card due date colliding with payday", () => {
  test("a card due on the 30th collides with the Q30 payday", () => {
    const info = computeCreditCardCycleInfo({ today: "2026-12-28", closingDay: 2, dueDay: 30 });
    expect(info.nextPaymentDueDate).toBe("2026-12-30");
    expect(info.sameDayPaydayCollision).toBe(true);
  });

  test("in February the Q30 payday is the last day of the month", () => {
    const info = computeCreditCardCycleInfo({ today: "2027-02-20", closingDay: 5, dueDay: 28 });
    expect(info.nextPaymentDueDate).toBe("2027-02-28");
    expect(info.sameDayPaydayCollision).toBe(true);
  });

  test("a card due on the 20th collides with no payday", () => {
    const info = computeCreditCardCycleInfo({ today: "2026-12-16", closingDay: 5, dueDay: 20 });
    expect(info.sameDayPaydayCollision).toBe(false);
  });
});

describe("projection income", () => {
  test("uses the configured net income per cycle", () => {
    env = createTestEnv();
    const queryService = new QueryProjectionService(env.handle, env.ledgerService, {
      expectedNetIncomePerCycleCents: cents(137717),
    });
    const { rows } = queryService.getProjection({ today: "2026-12-16", cyclesCount: 2 });
    expect(rows.map((row) => row.expectedIncomeCents)).toEqual([cents(137717), cents(137717)]);
  });

  test("keeps the seed default when nothing is configured", () => {
    env = createTestEnv();
    const { rows } = env.queryService.getProjection({ today: "2026-12-16", cyclesCount: 1 });
    expect(rows[0]?.expectedIncomeCents).toBe(cents(53400));
  });
});

describe("several credit cards", () => {
  test("the cycle summary reports every card and keeps the first as creditCard", () => {
    env = createTestEnv();
    new CatalogService(env.handle, env.ledgerService).createAccount({
      name: "Second card",
      type: "CreditCard",
      openingBalanceCents: -25000,
      dueDay: 30,
      closingDay: 2,
      monthlyInterestBps: 250,
    });
    const summary = env.queryService.getCycleSummary({ today: "2026-12-16" });
    expect(summary.creditCards.map((card) => card.debtCents)).toEqual([cents(91232), cents(25000)]);
    expect(summary.creditCard?.accountId).toBe("acc-credit");
  });
});

describe("OFX dates", () => {
  test("a transaction without DTPOSTED is rejected instead of dated 2026-01-01", () => {
    const ofx = `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<TRNAMT>-13.96<FITID>abc<NAME>Internet</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    expect(() => parseOfx(ofx)).toThrow(DomainError);
  });
});
