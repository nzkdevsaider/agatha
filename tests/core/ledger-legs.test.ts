import { afterEach, describe, expect, test } from "bun:test";
import { DomainError } from "../../src/core/errors";
import { computeTransactionLegs } from "../../src/core/ledger";
import { cents } from "../../src/core/money";
import { mutationProposals } from "../../src/db/schema";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

let env: TestEnv | undefined;

afterEach(() => {
  env?.cleanup();
  env = undefined;
});

describe("computeTransactionLegs", () => {
  test("expenses are always negative and income always positive", () => {
    expect(
      computeTransactionLegs({ type: "RealExpense", accountId: "a", amountCents: cents(500) }),
    ).toEqual([{ accountId: "a", amountCents: cents(-500) }]);
    expect(
      computeTransactionLegs({ type: "RealExpense", accountId: "a", amountCents: cents(-500) }),
    ).toEqual([{ accountId: "a", amountCents: cents(-500) }]);
    expect(
      computeTransactionLegs({ type: "Income", accountId: "a", amountCents: cents(-900) }),
    ).toEqual([{ accountId: "a", amountCents: cents(900) }]);
  });

  test("reconciliation adjustments keep their sign", () => {
    expect(
      computeTransactionLegs({
        type: "ReconciliationAdjustment",
        accountId: "a",
        amountCents: cents(-120),
      }),
    ).toEqual([{ accountId: "a", amountCents: cents(-120) }]);
  });

  test("a transfer debits the source and credits the counterparty", () => {
    expect(
      computeTransactionLegs({
        type: "Transfer",
        accountId: "a",
        counterpartyAccountId: "b",
        amountCents: cents(-700),
      }),
    ).toEqual([
      { accountId: "a", amountCents: cents(-700) },
      { accountId: "b", amountCents: cents(700) },
    ]);
  });

  test("a transfer without a distinct counterparty is a validation error", () => {
    for (const counterpartyAccountId of [undefined, "a"]) {
      expect(() =>
        computeTransactionLegs({
          type: "Transfer",
          accountId: "a",
          counterpartyAccountId,
          amountCents: cents(100),
        }),
      ).toThrow(DomainError);
    }
  });
});

describe("proposal preview uses the ledger sign rule", () => {
  test("a proposal that could never be approved is rejected when created", () => {
    env = createTestEnv();
    const testEnv = env;
    expect(() =>
      testEnv.proposalService.createProposal({
        idempotencyKey: "transfer-no-counterparty",
        source: "ai",
        summary: "Transfer with no destination",
        payload: {
          action: "create_transaction",
          data: {
            accountId: "acc-checking",
            type: "Transfer",
            amountCents: 1000,
            category: "Transfer",
            description: "Missing counterparty",
            occurredOn: "2026-12-16",
          },
        },
      }),
    ).toThrow(DomainError);
    expect(testEnv.handle.db.select().from(mutationProposals).all()).toHaveLength(0);
  });

  test("the previewed balances match the balances after approval", () => {
    env = createTestEnv();
    const { preview, proposal } = env.proposalService.createProposal({
      idempotencyKey: "savings-transfer-preview",
      source: "ai",
      summary: "Move $25 to savings",
      payload: {
        action: "create_transaction",
        data: {
          accountId: "acc-checking",
          counterpartyAccountId: "acc-savings",
          type: "Transfer",
          amountCents: -2500,
          category: "Savings",
          description: "Savings top-up",
          occurredOn: "2026-12-16",
        },
      },
    });
    env.proposalService.approveProposal(proposal.id);
    const after = env.ledgerService.getAccountBalances();
    expect(after["acc-checking"]).toBe(preview.afterBalances["acc-checking"]);
    expect(after["acc-savings"]).toBe(preview.afterBalances["acc-savings"]);
  });
});
