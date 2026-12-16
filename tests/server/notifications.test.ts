import { afterEach, describe, expect, test } from "bun:test";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

let env: TestEnv | undefined;

afterEach(() => {
  env?.cleanup();
  env = undefined;
});

interface NotificationView {
  id: string;
  kind: string;
  severity: string;
  entityId: string;
  params: Record<string, string | number>;
}

const post = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

async function listOn(today: string): Promise<NotificationView[]> {
  if (!env) throw new Error("env missing");
  const res = await createTestApp(env).request(`/api/notifications?today=${today}`);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { today: string; items: NotificationView[] };
  expect(body.today).toBe(today);
  return body.items;
}

const smartFitPrepare = (items: NotificationView[]) =>
  items.find((item) => item.kind === "obligation.prepare" && item.params.name === "Smart Fit Gym");

describe("notifications over HTTP", () => {
  test("lists the obligation reminders three days before the due date", async () => {
    env = createTestEnv();
    expect(smartFitPrepare(await listOn("2026-12-16"))).toBeUndefined();
    const prepare = smartFitPrepare(await listOn("2026-12-17"));
    expect(prepare).toMatchObject({ severity: "info", params: { date: "2026-12-20", days: 3 } });
  });

  test("lists a tentative movement on the due date and an overdue one after it", async () => {
    env = createTestEnv();
    const onDueDate = await listOn("2026-12-20");
    expect(
      onDueDate.find(
        (item) => item.kind === "obligation.tentative" && item.params.name === "Smart Fit Gym",
      ),
    ).toBeDefined();

    const later = await listOn("2026-12-21");
    expect(
      later.find(
        (item) => item.kind === "obligation.overdue" && item.params.name === "Smart Fit Gym",
      ),
    ).toMatchObject({ severity: "critical" });
  });

  test("lists items from most to least severe", async () => {
    env = createTestEnv();
    const severities = (await listOn("2026-12-21")).map((item) => item.severity);
    const rank = { critical: 0, warning: 1, info: 2 } as const;
    const ranks = severities.map((severity) => rank[severity as keyof typeof rank]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });

  test("emits card alerts for an expired card and a debt above the limit", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    await app.request(
      "/api/cards",
      post({
        kind: "credit",
        bank: "Banistmo",
        last4: "4242",
        creditLimitCents: 50000,
        openingDebtCents: 60000,
        expiryMonth: 1,
        expiryYear: 2020,
      }),
    );
    const items = await listOn("2026-12-16");
    expect(items.filter((item) => item.kind.startsWith("card."))).toEqual([
      expect.objectContaining({ kind: "card.expired", severity: "critical" }),
      expect.objectContaining({
        kind: "card.overLimit",
        severity: "warning",
        params: { label: "Banistmo •••• 4242", debtCents: 60000, limitCents: 50000 },
      }),
    ]);
  });

  test("lists pending proposals", async () => {
    env = createTestEnv();
    const { proposal } = env.proposalService.createProposal({
      idempotencyKey: "notif-proposal",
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
    });
    const items = await listOn("2026-12-16");
    expect(items.find((item) => item.kind === "proposal.pending")).toMatchObject({
      entityId: proposal.id,
      params: { summary: "Coffee" },
    });
  });

  test("dismissing hides the notification for good and is audited", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const prepare = smartFitPrepare(await listOn("2026-12-17"));
    if (!prepare) throw new Error("prepare notification missing");

    const res = await app.request(`/api/notifications/${encodeURIComponent(prepare.id)}/dismiss`, {
      method: "POST",
    });
    expect(res.status).toBe(200);
    expect(smartFitPrepare(await listOn("2026-12-18"))).toBeUndefined();

    const again = await app.request(
      `/api/notifications/${encodeURIComponent(prepare.id)}/dismiss`,
      { method: "POST" },
    );
    expect(again.status).toBe(200);

    const audit = (await (await app.request("/api/audit?actionPrefix=notification")).json()) as {
      items: Array<{ actor: string; action: string; entityId: string }>;
    };
    expect(audit.items[0]).toMatchObject({
      actor: "user:ui",
      action: "notification:dismiss",
      entityId: prepare.id,
    });
  });

  test("the dashboard counts the notifications of its day", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const items = await listOn("2026-12-21");
    const dashboard = (await (await app.request("/api/dashboard?today=2026-12-21")).json()) as {
      notificationCount: number;
      pendingTentativeCount: number;
    };
    expect(dashboard.notificationCount).toBe(items.length);
    expect(dashboard.pendingTentativeCount).toBeGreaterThan(0);
  });
});
