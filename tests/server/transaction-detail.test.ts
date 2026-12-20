import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { auditEvents } from "../../src/db/schema";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

let env: TestEnv | undefined;

afterEach(() => {
  env?.cleanup();
  env = undefined;
});

interface TransactionDetail {
  transaction: { id: string; description: string; amountCents: number };
  legs: { id: string; accountId: string; amountCents: number }[];
  origin: {
    actor: string | null;
    proposal: { id: string; source: string; modelId: string | null; summary: string } | null;
  };
}

function setup() {
  env = createTestEnv();
  const app = createTestApp(env);
  const post = async (url: string, body: unknown) =>
    (await (
      await app.request(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      })
    ).json()) as { transactionId: string };
  const detail = (id: string) => app.request(`/api/transactions/${id}`);
  return { env, post, detail };
}

const coffee = {
  accountId: "acc-checking",
  type: "RealExpense",
  amountCents: 500,
  category: "Groceries",
  description: "Coffee",
  occurredOn: "2026-12-16",
} as const;

function approveAiExpense(current: TestEnv) {
  const { proposal } = current.proposalService.createProposal({
    idempotencyKey: "detail-ai-1",
    modelId: "gemma4",
    summary: "Lunch at the office",
    source: "ai",
    payload: { action: "create_transaction", data: { ...coffee, description: "Lunch" } },
  });
  const approved = current.proposalService.approveProposal(proposal.id);
  if (!approved.committedTransactionId) throw new Error("Proposal was not committed");
  return { proposalId: proposal.id, transactionId: approved.committedTransactionId };
}

describe("GET /api/transactions/:id", () => {
  test("returns a movement recorded in the app with the user as its origin", async () => {
    const { post, detail } = setup();
    const { transactionId } = await post("/api/transactions", coffee);

    const res = await detail(transactionId);

    expect(res.status).toBe(200);
    const body = (await res.json()) as TransactionDetail;
    expect(body.transaction).toMatchObject({ id: transactionId, description: "Coffee" });
    expect(body.legs).toHaveLength(1);
    expect(body.origin).toEqual({ actor: "user:ui", proposal: null });
  });

  test("returns both legs of a transfer from either leg with one origin", async () => {
    const { post, detail } = setup();
    const { transactionId } = await post("/api/transactions", {
      ...coffee,
      type: "Transfer",
      counterpartyAccountId: "acc-savings",
      description: "Move to savings",
    });
    const first = (await (await detail(transactionId)).json()) as TransactionDetail;
    const otherLeg = first.legs.find((leg) => leg.id !== transactionId);
    if (!otherLeg) throw new Error("Missing transfer leg");

    const second = (await (await detail(otherLeg.id)).json()) as TransactionDetail;

    expect(first.legs.map((leg) => leg.amountCents).sort()).toEqual([-500, 500]);
    expect(second.legs.map((leg) => leg.id).sort()).toEqual(first.legs.map((leg) => leg.id).sort());
    expect(second.origin.actor).toBe("user:ui");
  });

  test("returns the AI proposal that originated an approved movement", async () => {
    const { env: current, detail } = setup();
    const { proposalId, transactionId } = approveAiExpense(current);

    const body = (await (await detail(transactionId)).json()) as TransactionDetail;

    expect(body.origin).toEqual({
      actor: "ai:gemma4",
      proposal: { id: proposalId, source: "ai", modelId: "gemma4", summary: "Lunch at the office" },
    });
  });

  test("falls back to the proposal for movements recorded before audit rows were linked", async () => {
    const { env: current, detail } = setup();
    const { transactionId } = approveAiExpense(current);
    current.handle.db
      .update(auditEvents)
      .set({ entityType: null, entityId: null })
      .where(eq(auditEvents.entityId, transactionId))
      .run();

    const body = (await (await detail(transactionId)).json()) as TransactionDetail;

    expect(body.origin.actor).toBe("ai:gemma4");
  });

  test("returns 404 for an unknown movement", async () => {
    const { detail } = setup();

    const res = await detail("tx-missing");

    expect(res.status).toBe(404);
  });
});
