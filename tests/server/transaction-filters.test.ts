import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { transactions } from "../../src/db/schema";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

let env: TestEnv | undefined;

afterEach(() => {
  env?.cleanup();
  env = undefined;
});

function seedExpenses(target: TestEnv) {
  const expenses = [
    { occurredOn: "2026-12-01", description: "Super 99 groceries", category: "Food" },
    { occurredOn: "2026-12-10", description: "Cable Onda internet", category: "Services" },
    { occurredOn: "2026-12-16", description: "Corner Market groceries", category: "Food" },
    { occurredOn: "2026-12-20", description: "Uber ride", category: "Transport" },
  ];
  for (const expense of expenses) {
    target.ledgerService.commitTransaction({
      accountId: "acc-checking",
      type: "RealExpense",
      amountCents: 1500,
      ...expense,
    } as Parameters<TestEnv["ledgerService"]["commitTransaction"]>[0]);
  }
}

const descriptions = async (query: string) => {
  if (!env) throw new Error("env missing");
  const res = await createTestApp(env).request(`/api/transactions${query}`);
  const body = (await res.json()) as { total: number; items: Array<{ description: string }> };
  return { status: res.status, total: body.total, items: body.items?.map((i) => i.description) };
};

describe("GET /api/transactions filters", () => {
  test("from and to bound the occurrence date inclusively", async () => {
    env = createTestEnv();
    seedExpenses(env);
    expect(await descriptions("?from=2026-12-10&to=2026-12-16")).toEqual({
      status: 200,
      total: 2,
      items: ["Corner Market groceries", "Cable Onda internet"],
    });
  });

  test("q matches description or category, ignoring case", async () => {
    env = createTestEnv();
    seedExpenses(env);
    expect((await descriptions("?q=GROCERIES")).items).toEqual([
      "Corner Market groceries",
      "Super 99 groceries",
    ]);
    expect((await descriptions("?q=transport")).items).toEqual(["Uber ride"]);
  });

  test("q with a number matches amounts that start with it", async () => {
    env = createTestEnv();
    const amounts = [
      { description: "Forty flat", amountCents: 4000, occurredOn: "2026-12-01" },
      { description: "Forty ninety", amountCents: 4099, occurredOn: "2026-12-02" },
      { description: "Hundred forty", amountCents: 14000, occurredOn: "2026-12-03" },
      { description: "Four", amountCents: 400, occurredOn: "2026-12-04" },
    ];
    for (const expense of amounts) {
      env.ledgerService.commitTransaction({
        accountId: "acc-checking",
        type: "RealExpense",
        category: "Misc",
        ...expense,
      } as Parameters<TestEnv["ledgerService"]["commitTransaction"]>[0]);
    }
    expect((await descriptions("?q=40")).items).toEqual(["Forty ninety", "Forty flat"]);
    expect((await descriptions("?q=40.9")).items).toEqual(["Forty ninety"]);
    expect((await descriptions("?q=%2440.00")).items).toEqual(["Forty flat"]);
    expect((await descriptions("?q=Four")).items).toEqual(["Four"]);
  });

  test("total counts every match while the page stays limited", async () => {
    env = createTestEnv();
    seedExpenses(env);
    expect(await descriptions("?from=2026-12-01&limit=1&offset=1")).toEqual({
      status: 200,
      total: 4,
      items: ["Corner Market groceries"],
    });
  });

  test("sort=recorded lists the most recently recorded movements first", async () => {
    env = createTestEnv();
    seedExpenses(env);
    const { transactionId } = env.ledgerService.commitTransaction({
      accountId: "acc-checking",
      type: "RealExpense",
      amountCents: 90000,
      category: "Housing",
      description: "Backdated rent",
      occurredOn: "2026-11-20",
    });
    env.handle.db
      .update(transactions)
      .set({ createdAt: "2099-01-01T00:00:00.000Z" })
      .where(eq(transactions.id, transactionId))
      .run();

    expect((await descriptions("?sort=recorded&limit=1")).items).toEqual(["Backdated rent"]);
    expect((await descriptions("?limit=1")).items).toEqual(["Uber ride"]);
  });

  test("an impossible date is rejected", async () => {
    env = createTestEnv();
    expect((await descriptions("?from=2026-02-31")).status).toBe(400);
  });
});
