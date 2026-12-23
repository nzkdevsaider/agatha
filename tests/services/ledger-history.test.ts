import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { LedgerHistory } from "../../src/services/ledger-history";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

const expense = (description: string, amountCents: number) =>
  ({
    accountId: "acc-checking",
    type: "RealExpense",
    amountCents,
    category: "Food",
    description,
    occurredOn: "2026-12-20",
  }) as const;

describe("ledger commit history", () => {
  let env: TestEnv;
  let history: LedgerHistory;
  let backups: number;

  beforeEach(() => {
    env = createTestEnv();
    backups = 0;
    history = new LedgerHistory(env.handle, () => {
      backups++;
    });
  });

  afterEach(() => {
    env.cleanup();
  });

  const balance = () => env.ledgerService.getAccountBalances()["acc-checking"] as number;
  const run = (sql: string) => env.handle.sqlite.run(sql);
  const commit = (description: string, amountCents = 900) =>
    env.ledgerService.commitTransaction(expense(description, amountCents));
  const names = () => history.list().commits.map((c) => c.movements.map((m) => m.description));
  const head = () => history.list().head as string;
  const id = (description: string) =>
    history.list().commits.find((c) => c.movements.some((m) => m.description === description))
      ?.operationId as string;
  const obligationId = () => {
    env.queryService.getCycleSummary({ today: "2026-12-16", payCycleId: "2026-12-Q15" });
    return (
      env.handle.sqlite.query("SELECT id FROM cycle_obligations LIMIT 1").get() as { id: string }
    ).id;
  };
  const obligation = (key: string) =>
    env.handle.sqlite
      .query("SELECT status, transaction_id FROM cycle_obligations WHERE id = ?")
      .get(key);
  const pay = (key: string) =>
    env.ledgerService.payObligation(key, {
      actualCents: 1000,
      paidOn: "2026-12-20",
      accountId: "acc-checking",
    });

  test("every operation is a verified commit, newest first", () => {
    commit("Lunch");
    const { proposal } = env.proposalService.createProposal({
      idempotencyKey: "batch-1",
      source: "ai",
      summary: "Batch",
      payload: {
        action: "create_transactions",
        data: { transactions: [expense("Coffee", 650), expense("Taxi", 1200)] },
      },
    } as never);
    env.proposalService.approveProposal(proposal.id);
    expect(names().map((n) => n.sort())).toEqual([["Coffee", "Taxi"], ["Lunch"]]);
    expect(history.list().verification).toEqual({ ok: true, brokenOperationId: null, orphans: 0 });
  });

  test("a manual edit breaks the chain, recategorizing does not", () => {
    commit("Lunch");
    commit("Coffee");
    run("UPDATE transactions SET category = 'Other'");
    expect(history.list().verification.ok).toBe(true);
    run("UPDATE transactions SET amount_cents = -1 WHERE description = 'Lunch'");
    expect(history.list().verification).toMatchObject({
      ok: false,
      brokenOperationId: id("Lunch"),
    });
    expect(() => history.drop(id("Coffee"), head())).toThrow();
  });

  test("dropping a middle commit removes it without leaving entries", () => {
    commit("Lunch", 100);
    commit("Coffee", 200);
    commit("Taxi", 400);
    const before = balance();
    history.drop(id("Coffee"), head());
    expect(names()).toEqual([["Taxi"], ["Lunch"]]);
    expect(env.ledgerService.getAllLedgerEntries()).toHaveLength(2);
    expect(balance()).toBe(before + 200);
    expect(history.list().verification.ok).toBe(true);
    expect(backups).toBe(1);
  });

  test("resetting to a commit deletes everything after it", () => {
    commit("Lunch");
    commit("Coffee");
    commit("Taxi");
    history.resetTo(id("Lunch"), head());
    expect(names()).toEqual([["Lunch"]]);
  });

  test("deleting a payment marks the obligation unpaid again", () => {
    const key = obligationId();
    const unpaid = obligation(key);
    pay(key);
    history.drop(history.list().commits[0]?.operationId as string, head());
    expect(obligation(key)).toEqual(unpaid);
  });

  test("deleting an undone payment brings the payment back", () => {
    const key = obligationId();
    pay(key);
    const paid = obligation(key);
    env.ledgerService.unpayObligation(key);
    expect(() => history.drop(history.list().commits[1]?.operationId as string, head())).toThrow();
    history.drop(history.list().commits[0]?.operationId as string, head());
    expect(obligation(key)).toEqual(paid);
    expect(history.list().verification.ok).toBe(true);
  });

  test("deleting a card reconciliation removes its snapshot", () => {
    env.ledgerService.reconcileCreditCard({
      accountId: "acc-credit",
      statementClosingDate: "2026-12-20",
      actualStatementDebtCents: 5000,
    });
    history.drop(history.list().commits[0]?.operationId as string, head());
    expect(env.handle.sqlite.query("SELECT * FROM statement_snapshots").all()).toEqual([]);
  });

  test("refuses a stale head", () => {
    commit("Lunch");
    const seen = head();
    commit("Coffee");
    expect(() => history.drop(id("Lunch"), seen)).toThrow();
    expect(names()).toHaveLength(2);
  });

  test("seals existing history once and erases earlier Revert pairs", () => {
    const kept = commit("Lunch");
    const wrong = commit("Coffee");
    env.handle.sqlite.transaction(() =>
      env.ledgerService.reverseTransactionInTx(wrong.transactionId, {
        occurredOn: "2026-12-20" as never,
        descriptionPrefix: "Revert",
        actor: "user",
      }),
    )();
    run("DELETE FROM ledger_commits");
    history.initialize();
    history.initialize();
    expect(names()).toEqual([["Lunch"]]);
    expect(env.ledgerService.getAllLedgerEntries().map((e) => e.id)).toEqual([kept.transactionId]);
    expect(history.list().verification.ok).toBe(true);
    expect(backups).toBe(1);
  });

  test("a commit a later reconciliation was computed from cannot be deleted", () => {
    env.ledgerService.commitTransaction({ ...expense("Card buy", 5000), accountId: "acc-credit" });
    env.ledgerService.reconcileCreditCard({
      accountId: "acc-credit",
      statementClosingDate: "2026-12-20",
      actualStatementDebtCents: 8000,
    });
    expect(() => history.drop(id("Card buy"), head())).toThrow();
  });

  test("an old undone payment cannot be brought back on its own", () => {
    const key = obligationId();
    pay(key);
    env.ledgerService.unpayObligation(key);
    run("DELETE FROM ledger_commits");
    run("UPDATE transactions SET reverses_id = NULL");
    history.initialize();
    const reversal = history.list().commits[0]?.operationId as string;
    expect(() => history.drop(reversal, head())).toThrow();
  });

  test("backfill keeps Revert rows that other records depend on", () => {
    const spent = commit("Lunch");
    const undo = (transactionId: string) =>
      env.handle.sqlite.transaction(() =>
        env.ledgerService.reverseTransactionInTx(transactionId, {
          occurredOn: "2026-12-20" as never,
          descriptionPrefix: "Revert",
          actor: "user",
        }),
      )();
    undo(spent.transactionId);
    const first = env.handle.sqlite
      .query("SELECT id FROM transactions WHERE reverses_id = ?")
      .get(spent.transactionId) as { id: string };
    undo(first.id);
    const before = balance();
    run("DELETE FROM ledger_commits");
    history.initialize();
    expect(balance()).toBe(before);
    expect(env.ledgerService.getAllLedgerEntries()).toHaveLength(3);
  });

  test("an old reconciliation with no difference still protects earlier purchases", () => {
    env.ledgerService.commitTransaction({ ...expense("Card buy", 5000), accountId: "acc-credit" });
    env.ledgerService.reconcileCreditCard({
      accountId: "acc-credit",
      statementClosingDate: "2026-12-20",
      actualStatementDebtCents: -(env.ledgerService.getAccountBalances()["acc-credit"] as number),
    });
    run("DELETE FROM ledger_commits");
    history.initialize();
    expect(() => history.drop(id("Card buy"), head())).toThrow();
  });
});
