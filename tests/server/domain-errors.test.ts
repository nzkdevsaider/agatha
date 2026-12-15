import { afterEach, describe, expect, test } from "bun:test";
import { parseCivilDate } from "../../src/core/calendar";
import { DomainError } from "../../src/core/errors";
import { createAgathaApp } from "../../src/server/routes";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

let env: TestEnv;

const PAY_BODY = { actualCents: 1000, paidOn: "2026-12-16", accountId: "acc-checking" };

afterEach(() => env?.cleanup());

function appFor(testEnv: TestEnv) {
  return createAgathaApp({
    handle: testEnv.handle,
    ledgerService: testEnv.ledgerService,
    queryService: testEnv.queryService,
    proposalService: testEnv.proposalService,
    receiptStore: testEnv.receiptStore,
    dataDir: testEnv.dataDir,
    backupDir: testEnv.backupDir,
  });
}

async function postJson(app: ReturnType<typeof appFor>, url: string, body: unknown) {
  const res = await app.request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as { error: string; message: string } };
}

describe("typed domain errors", () => {
  test("paying an unknown obligation returns 404 NOT_FOUND", async () => {
    env = createTestEnv();
    const res = await postJson(appFor(env), "/api/obligations/missing-id/pay", PAY_BODY);
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("OBLIGATION_NOT_FOUND");
  });

  test("a transfer without counterparty returns 400 VALIDATION", async () => {
    env = createTestEnv();
    const res = await postJson(appFor(env), "/api/transactions", {
      accountId: "acc-checking",
      type: "Transfer",
      amountCents: 1000,
      category: "Transfer",
      description: "Move money",
      occurredOn: "2026-12-16",
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("TRANSFER_COUNTERPARTY_REQUIRED");
  });

  test("paying an obligation twice still returns 409 OBLIGATION_ALREADY_PAID", async () => {
    env = createTestEnv();
    const app = appFor(env);
    const dash = await app.request("/api/dashboard?today=2026-12-16&payCycleId=2026-12-Q15");
    const { obligations } = (await dash.json()) as {
      obligations: Array<{ id: string; status: string }>;
    };
    const unpaid = obligations.find((o) => !o.status.startsWith("Paid"));
    expect(unpaid).toBeDefined();
    const first = await postJson(app, `/api/obligations/${unpaid?.id}/pay`, PAY_BODY);
    expect(first.status).toBe(200);
    const second = await postJson(app, `/api/obligations/${unpaid?.id}/pay`, PAY_BODY);
    expect(second.status).toBe(409);
    expect(second.body).toEqual({
      error: "OBLIGATION_ALREADY_PAID",
      message: "Obligation has already been paid",
    });
  });

  test("core date parsing throws a VALIDATION DomainError", () => {
    try {
      parseCivilDate("2026-02-31");
      throw new Error("expected parseCivilDate to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).kind).toBe("VALIDATION");
    }
  });
});
