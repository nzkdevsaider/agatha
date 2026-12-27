import { afterEach, describe, expect, test } from "bun:test";
import type { AppNotification } from "../../src/core/notifications";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

let env: TestEnv | undefined;

afterEach(() => {
  env?.cleanup();
  env = undefined;
});

const post = (body: unknown = {}) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

function setup(today: string) {
  env = createTestEnv();
  let instant = new Date(`${today}T15:00:00.000Z`);
  const app = createTestApp(env, { now: () => instant });
  const list = async () => {
    const res = await app.request("/api/notifications");
    expect(res.status).toBe(200);
    return ((await res.json()) as { items: AppNotification[] }).items;
  };
  const act = (item: AppNotification, actionId: string, body?: unknown) =>
    app.request(`/api/notifications/${item.id}/actions/${actionId}`, post(body));
  const travel = (day: string) => {
    instant = new Date(`${day}T15:00:00.000Z`);
  };
  return { env: env as TestEnv, app, list, act, travel };
}

const smartFit = (items: AppNotification[], kind: string) =>
  items.find((item) => item.kind === kind && item.params.name === "Smart Fit Gym");

const stageCoffee = (testEnv: TestEnv, key: string) =>
  testEnv.proposalService.createProposal({
    idempotencyKey: key,
    summary: "Coffee",
    source: "ai",
    payload: {
      action: "create_transaction",
      data: {
        accountId: "acc-checking",
        type: "RealExpense",
        amountCents: 500,
        category: "Food",
        description: "Coffee",
        occurredOn: "2026-12-16",
      },
    },
  }).proposal;

describe("notifications over HTTP", () => {
  test("delivers the reminder three days before the due date", async () => {
    const { list, travel } = setup("2026-12-16");
    expect(smartFit(await list(), "obligation.prepare")).toBeUndefined();
    travel("2026-12-17");
    expect(smartFit(await list(), "obligation.prepare")).toMatchObject({
      severity: "info",
      params: { date: "2026-12-20" },
      readAt: null,
      resolvedAt: null,
    });
  });

  test("acting on a notification that does not exist is a 404", async () => {
    const { act } = setup("2026-12-17");
    expect((await act({ id: "missing" } as AppNotification, "pay")).status).toBe(404);
  });

  test("pay resolves the tentative movement and marks it read", async () => {
    const { list, act, app } = setup("2026-12-20");
    const tentative = smartFit(await list(), "obligation.tentative");
    if (!tentative) throw new Error("tentative notification missing");

    expect(tentative.fields.map((field) => field.labelKey ?? field.label)).toEqual([
      "notifications.field.account",
      "notifications.field.category",
      "notifications.field.amount",
      "Checking / Visa Debit",
    ]);

    const res = await act(tentative, "pay");
    expect(res.status).toBe(200);
    const audit = (await (await app.request("/api/audit?actionPrefix=notification")).json()) as {
      items: Array<{ action: string; details: unknown }>;
    };
    expect(audit.items[0]?.action).toBe("notification:pay");
    expect(JSON.stringify(audit.items[0])).toContain("transactionId");

    const after = smartFit(await list(), "obligation.tentative");
    expect(after?.resolvedAt).not.toBeNull();
    expect(after?.readAt).not.toBeNull();
    expect((await act(tentative, "pay")).status).toBe(409);
  });

  test("delivers the overdue notice and resolves the earlier reminder", async () => {
    const { list, travel } = setup("2026-12-17");
    await list();
    travel("2026-12-21");
    const items = await list();
    expect(smartFit(items, "obligation.overdue")).toMatchObject({ severity: "critical" });
    expect(smartFit(items, "obligation.prepare")?.resolvedAt).not.toBeNull();
  });

  test("emits card alerts for an expired card and a debt above the limit", async () => {
    const { list, app } = setup("2026-12-16");
    await app.request(
      "/api/cards",
      post({
        kind: "credit",
        bank: "Northwind",
        last4: "4242",
        creditLimitCents: 50000,
        openingDebtCents: 60000,
        expiryMonth: 1,
        expiryYear: 2020,
      }),
    );
    expect((await list()).filter((item) => item.kind.startsWith("card."))).toEqual([
      expect.objectContaining({ kind: "card.expired", severity: "critical" }),
      expect.objectContaining({
        kind: "card.overLimit",
        severity: "warning",
        params: { label: "Northwind •••• 4242", debtCents: 60000, limitCents: 50000 },
      }),
    ]);
  });

  test("approving a stale proposal asks for the current revision first", async () => {
    const { env: testEnv, list, act } = setup("2030-01-10");
    const proposal = stageCoffee(testEnv, "stale");
    testEnv.ledgerService.commitTransaction({
      accountId: "acc-checking",
      type: "RealExpense",
      amountCents: 100,
      category: "Food",
      description: "Bread",
      occurredOn: "2026-12-16",
    });
    const item = (await list()).find((candidate) => candidate.entityId === proposal.id);
    if (!item) throw new Error("proposal notification missing");

    const stale = await act(item, "approve");
    expect(stale.status).toBe(409);
    const body = (await stale.json()) as {
      error: string;
      details: { currentLedgerRevision: number };
    };
    expect(body.error).toBe("STALE_REVISION");

    const retry = await act(item, "approve", {
      expectedRevision: body.details.currentLedgerRevision,
    });
    expect(retry.status).toBe(200);
    expect(testEnv.proposalService.listProposals("pending")).toEqual([]);
  });

  test("rejects actions the notification does not offer", async () => {
    const { env: testEnv, list, act } = setup("2030-01-10");
    const proposal = stageCoffee(testEnv, "unknown-action");
    const item = (await list()).find((candidate) => candidate.entityId === proposal.id);
    if (!item) throw new Error("proposal notification missing");
    expect((await act(item, "pay")).status).toBe(400);
    expect(testEnv.proposalService.listProposals("pending")).toHaveLength(1);
  });

  test("marking as read is remembered and the dashboard counts the unread", async () => {
    const { list, app } = setup("2026-12-21");
    const items = await list();
    const unread = async () =>
      (
        (await (await app.request("/api/dashboard?today=2026-12-21")).json()) as {
          notificationCount: number;
        }
      ).notificationCount;
    expect(await unread()).toBe(items.length);

    const [first] = items;
    const res = await app.request(`/api/notifications/${first?.id}/read`, post());
    expect(res.status).toBe(200);
    expect((await list()).find((item) => item.id === first?.id)?.readAt).not.toBeNull();
    expect(await unread()).toBe(items.length - 1);
  });
});
