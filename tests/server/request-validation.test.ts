import { afterEach, describe, expect, test } from "bun:test";
import { CivilDateSchema, PayCycleIdSchema } from "../../src/core/schemas";
import { mutationProposals } from "../../src/db/schema";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

let env: TestEnv;

afterEach(() => env?.cleanup());

const COFFEE_PROPOSAL = {
  idempotencyKey: "key-coffee-validation",
  modelId: "test-model",
  summary: "Log coffee purchase $4.50",
  payload: {
    action: "create_transaction",
    data: {
      accountId: "acc-checking",
      type: "RealExpense",
      amountCents: 450,
      category: "Discretionary",
      description: "Coffee in David",
      occurredOn: "2026-12-15",
    },
  },
};

describe("request validation", () => {
  test("civil dates and pay cycle ids must exist on the calendar", () => {
    expect(CivilDateSchema.safeParse("2026-02-31").success).toBe(false);
    expect(CivilDateSchema.safeParse("2026-02-28").success).toBe(true);
    expect(PayCycleIdSchema.safeParse("2026-13-Q15").success).toBe(false);
    expect(PayCycleIdSchema.safeParse("2026-12-Q30").success).toBe(true);
  });

  test("non-numeric query params return 400 instead of NaN", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    expect((await app.request("/api/ai/read/projection?cycles=abc")).status).toBe(400);
    expect((await app.request("/api/audit?limit=x")).status).toBe(400);
  });

  test("numeric query params keep their previous clamping", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const projection = await app.request("/api/ai/read/projection?cycles=100");
    expect(projection.status).toBe(200);
    const projectionBody = (await projection.json()) as { data: { rows: unknown[] } };
    expect(projectionBody.data.rows.length).toBe(24);
    const tx = await app.request("/api/ai/read/transactions?limit=100");
    expect(tx.status).toBe(200);
    expect(((await tx.json()) as { data: { limit: number } }).data.limit).toBe(50);
  });

  test("the server sets the proposal source, not the caller", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const res = await app.request("/api/proposals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...COFFEE_PROPOSAL, source: "mobile_capture" }),
    });
    expect(res.status).toBe(201);
    const [row] = env.handle.db.select().from(mutationProposals).all();
    expect(row?.source).toBe("ai");
  });

  test("approving with a malformed body returns 400", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const created = await app.request("/api/proposals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(COFFEE_PROPOSAL),
    });
    const { proposal } = (await created.json()) as { proposal: { id: string } };
    const res = await app.request(`/api/proposals/${proposal.id}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not json",
    });
    expect(res.status).toBe(400);
  });

  test("proposal list limits keep their previous clamping", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    for (let index = 0; index < 60; index++) {
      env.proposalService.createProposal({
        ...COFFEE_PROPOSAL,
        idempotencyKey: `clamp-${index}`,
        source: "ai",
      } as Parameters<typeof env.proposalService.createProposal>[0]);
    }
    const count = async (query: string) =>
      ((await (await app.request(`/api/proposals${query}`)).json()) as { items: unknown[] }).items
        .length;
    expect(await count("?limit=100")).toBe(50);
    expect(await count("?limit=51")).toBe(50);
    expect(await count("?limit=-5")).toBe(1);
    expect(await count("?limit=2.5")).toBe(2);
    expect(await count("?limit=abc")).toBe(20);
    expect(await count("?limit=0")).toBe(20);
    expect(await count("")).toBe(60);
  });
});
