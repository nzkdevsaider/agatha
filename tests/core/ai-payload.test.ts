import { afterEach, describe, expect, test } from "bun:test";
import { AI_PAYLOAD_MAX_CHARS, enforcePayloadBudget, redactPii } from "../../src/core/ai-payload";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

let env: TestEnv | undefined;

afterEach(() => {
  env?.cleanup();
  env = undefined;
});

const bigPayload = () => ({
  cycle: "2026-12-Q15",
  items: Array.from({ length: 1000 }, (_, index) => ({
    id: `tx-${index}`,
    description: `Grocery run number ${index} at the supermarket`,
    amountCents: -1234,
  })),
  notes: ["a", "b"],
});

describe("enforcePayloadBudget", () => {
  test("trims the largest array from the tail until the payload fits", () => {
    const result = enforcePayloadBudget(bigPayload());
    expect(JSON.stringify(result.data).length).toBeLessThanOrEqual(AI_PAYLOAD_MAX_CHARS);
    expect(result.truncated).toBe(true);
    expect(result.estimatedTokens).toBeLessThanOrEqual(4000);
    expect(result.data.items[0]?.id).toBe("tx-0");
    expect(result.data.items.length + (result.omitted?.items ?? 0)).toBe(1000);
    expect(result.data.cycle).toBe("2026-12-Q15");
    expect(result.data.notes).toEqual(["a", "b"]);
  });

  test("leaves a payload under budget untouched", () => {
    const payload = { cycle: "2026-12-Q15", items: [{ id: "tx-1" }] };
    const result = enforcePayloadBudget(payload);
    expect(result).toEqual({
      data: payload,
      truncated: false,
      estimatedTokens: Math.ceil(JSON.stringify(payload).length / 4),
    });
  });

  test("trims arrays that hold undefined entries", () => {
    const payload = { items: [...bigPayload().items, undefined] };
    const result = enforcePayloadBudget(payload);
    expect(JSON.stringify(result.data).length).toBeLessThanOrEqual(AI_PAYLOAD_MAX_CHARS);
  });

  test("does not mutate the caller's payload", () => {
    const payload = bigPayload();
    enforcePayloadBudget(payload);
    expect(payload.items).toHaveLength(1000);
  });
});

describe("redactPii", () => {
  test("masks bank, last4 and bank transaction ids at any depth", () => {
    const redacted = redactPii({
      accounts: [{ id: "acc-1", bank: "Panama Bank", last4: "1234", name: "Checking" }],
      items: [{ id: "tx-1", externalFitId: "1142740412" }],
    });
    expect(redacted).toEqual({
      accounts: [{ id: "acc-1", bank: "[REDACTED]", last4: "****", name: "Checking" }],
      items: [{ id: "tx-1", externalFitId: "[REDACTED]" }],
    });
  });

  test("keeps null values as null", () => {
    expect(redactPii({ bank: null, last4: null })).toEqual({ bank: null, last4: null });
  });
});

describe("AI read endpoints", () => {
  test("the redaction toggle applies on the next request without a restart", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const read = async () =>
      (await (await app.request("/api/ai/read/cycle-summary?today=2026-12-15")).json()) as {
        data: { accounts: Array<{ id: string; bank: string | null }> };
      };
    const checkingBank = async () =>
      (await read()).data.accounts.find((account) => account.id === "acc-checking")?.bank;

    expect(await checkingBank()).toBe("[REDACTED]");
    await app.request("/api/ai/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ redactPii: false }),
    });
    expect(await checkingBank()).toBe("Panama Bank");
  });

  test("bank transaction ids are redacted from AI transaction reads", async () => {
    env = createTestEnv();
    env.ledgerService.commitTransaction({
      accountId: "acc-checking",
      type: "Income",
      amountCents: 137717,
      category: "Payroll",
      description: "ACH payroll",
      occurredOn: "2026-12-15",
      externalFitId: "1142740412",
    });
    const res = await createTestApp(env).request("/api/ai/read/transactions");
    const body = (await res.json()) as { data: { items: Array<{ externalFitId: string | null }> } };
    expect(body.data.items.map((item) => item.externalFitId)).toContain("[REDACTED]");
    expect(JSON.stringify(body)).not.toContain("1142740412");
  });
});
