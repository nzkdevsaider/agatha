import { afterEach, expect, test } from "bun:test";
import { transactions } from "../../src/db/schema";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

let env: TestEnv;

afterEach(() => env?.cleanup());

test("an OFX commit that fails on a later row leaves no partial import", async () => {
  env = createTestEnv();
  const app = createTestApp(env);
  const before = env.handle.db.select().from(transactions).all().length;
  const revisionBefore = env.ledgerService.getLedgerRevision();

  const res = await app.request("/api/import/ofx/commit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      accountId: "acc-checking",
      items: [
        {
          fitId: "atomic-1",
          postedOn: "2026-12-15",
          amountCents: 137717,
          type: "Income",
          category: "Payroll",
          description: "ACH payroll",
          decision: "import",
        },
        {
          fitId: "atomic-2",
          postedOn: "2026-12-15",
          amountCents: -5000,
          type: "Transfer",
          category: "Transfer",
          description: "Transfer with no counterparty",
          decision: "import",
        },
      ],
    }),
  });

  expect(res.status).toBe(400);
  expect(((await res.json()) as { error: string }).error).toBe("TRANSFER_COUNTERPARTY_REQUIRED");
  expect(env.handle.db.select().from(transactions).all().length).toBe(before);
  expect(env.ledgerService.getLedgerRevision()).toBe(revisionBefore);
});
