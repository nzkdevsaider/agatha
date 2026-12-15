import { afterEach, describe, expect, test } from "bun:test";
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
    { occurredOn: "2026-12-16", description: "Riba Smith groceries", category: "Food" },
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
      items: ["Riba Smith groceries", "Cable Onda internet"],
    });
  });

  test("q matches description or category, ignoring case", async () => {
    env = createTestEnv();
    seedExpenses(env);
    expect((await descriptions("?q=GROCERIES")).items).toEqual([
      "Riba Smith groceries",
      "Super 99 groceries",
    ]);
    expect((await descriptions("?q=transport")).items).toEqual(["Uber ride"]);
  });

  test("total counts every match while the page stays limited", async () => {
    env = createTestEnv();
    seedExpenses(env);
    expect(await descriptions("?from=2026-12-01&limit=1&offset=1")).toEqual({
      status: 200,
      total: 4,
      items: ["Riba Smith groceries"],
    });
  });

  test("an impossible date is rejected", async () => {
    env = createTestEnv();
    expect((await descriptions("?from=2026-02-31")).status).toBe(400);
  });
});
