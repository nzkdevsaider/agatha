import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { NotificationDraft } from "../../src/core/notifications";
import type { NotificationChannel } from "../../src/services/notification-channels/types";
import { createWebhookChannel } from "../../src/services/notification-channels/webhook";
import { NotificationService } from "../../src/services/notification-service";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

let env: TestEnv;

beforeEach(() => {
  env = createTestEnv();
});

afterEach(() => {
  env.cleanup();
});

const NOW = new Date("2026-12-20T15:00:00.000Z");
const LATER = new Date("2026-12-22T15:00:00.000Z");

const draft = (overrides: Partial<NotificationDraft> = {}): NotificationDraft => ({
  module: "demo",
  key: "demo:1",
  kind: "demo.kind",
  severity: "info",
  entityType: "demo",
  entityId: "1",
  params: {},
  fields: [],
  scheduledFor: "2026-12-20T13:00:00.000Z",
  actions: [],
  ...overrides,
});

function planned(drafts: () => NotificationDraft[], channels: NotificationChannel[] = []) {
  return new NotificationService(
    env.handle,
    [{ module: "demo", plan: drafts }],
    channels,
    (notification) => ({
      id: notification.id,
      module: notification.module,
      kind: notification.kind,
      severity: notification.severity,
      title: notification.key,
      description: "",
      thumbnailUrl: null,
      actions: [],
      deliveredAt: notification.deliveredAt,
    }),
  );
}

const keys = (service: NotificationService) => service.list().map((item) => item.key);

describe("notification queue", () => {
  test("holds a scheduled notification until its time and delivers it once", () => {
    const service = planned(() => [draft({ scheduledFor: "2026-12-21T13:00:00.000Z" })]);
    service.tick(NOW);
    expect(keys(service)).toEqual([]);
    service.tick(LATER);
    const [first] = service.list();
    service.tick(new Date("2026-12-23T15:00:00.000Z"));
    expect(service.list()).toEqual([first as NonNullable<typeof first>]);
  });

  test("drops a pending one that is no longer planned and resolves a delivered one", () => {
    let drafts = [draft(), draft({ key: "demo:2", scheduledFor: "2026-12-25T13:00:00.000Z" })];
    const service = planned(() => drafts);
    service.tick(NOW);
    drafts = [];
    service.tick(NOW);
    expect(service.list()).toHaveLength(1);
    expect(service.list()[0]).toMatchObject({ resolvedAt: NOW.toISOString() });
    expect(service.unreadCount()).toBe(0);
    service.tick(new Date("2026-12-26T15:00:00.000Z"));
    expect(keys(service)).toEqual(["demo:1"]);
  });

  test("delivers again when a resolved condition returns", () => {
    let drafts = [draft()];
    const service = planned(() => drafts);
    service.tick(NOW);
    drafts = [];
    service.tick(NOW);
    drafts = [draft()];
    service.tick(LATER);
    expect(service.list()).toEqual([
      expect.objectContaining({ resolvedAt: null, readAt: null, deliveredAt: LATER.toISOString() }),
    ]);
  });

  test("marks as read without delivering it again", () => {
    const service = planned(() => [draft()]);
    service.tick(NOW);
    const [item] = service.list();
    service.markRead(item?.id ?? "", LATER);
    service.tick(LATER);
    expect(service.list()[0]?.readAt).toBe(LATER.toISOString());
    expect(service.unreadCount()).toBe(0);
  });

  test("never hides an active notification behind a long resolved history", () => {
    const active = draft({ key: "demo:active" });
    let drafts = [active];
    const service = planned(() => drafts);
    service.tick(NOW);
    drafts = [active, ...Array.from({ length: 120 }, (_, n) => draft({ key: `demo:old-${n}` }))];
    service.tick(LATER);
    drafts = [active];
    service.tick(LATER);
    expect(keys(service)).toContain("demo:active");
    expect(service.list()).toHaveLength(101);
  });

  test("lets a module emit at once, schedule for later and cancel before delivery", () => {
    const service = planned(() => []);
    service.emit(draft({ key: "demo:now" }), NOW);
    service.schedule(draft({ key: "demo:later" }), new Date("2026-12-21T13:00:00.000Z"));
    service.schedule(draft({ key: "demo:cancelled" }), new Date("2026-12-21T13:00:00.000Z"));
    expect(service.cancel("demo", "demo:cancelled")).toBe(true);
    expect(service.cancel("demo", "demo:now")).toBe(false);
    service.tick(LATER);
    expect(keys(service).sort()).toEqual(["demo:later", "demo:now"]);
  });
});

describe("webhook channel", () => {
  const webhook = (status: () => number, calls: Request[]) =>
    createWebhookChannel({
      url: () => "https://example.test/hook",
      secret: () => "secret",
      fetchImpl: (async (input, init) => {
        calls.push(new Request(input as string, init));
        return new Response(null, { status: status() });
      }) as typeof fetch,
    });

  test("posts each delivered notification once, signed", async () => {
    const calls: Request[] = [];
    const service = planned(() => [draft()], [webhook(() => 204, calls)]);
    service.tick(NOW);
    await service.deliver(NOW);
    await service.deliver(LATER);
    expect(calls).toHaveLength(1);
    const body = await (calls[0] as Request).text();
    expect(JSON.parse(body)).toMatchObject({ title: "demo:1", module: "demo" });
    const signature = new Bun.CryptoHasher("sha256", "secret").update(body).digest("hex");
    expect(calls[0]?.headers.get("x-agatha-signature")).toBe(`sha256=${signature}`);
  });

  test("retries with backoff and gives up after five attempts", async () => {
    const calls: Request[] = [];
    const service = planned(() => [draft()], [webhook(() => 500, calls)]);
    service.tick(NOW);
    await service.deliver(NOW);
    await service.deliver(NOW);
    expect(calls).toHaveLength(1);
    for (let hour = 1; hour <= 10; hour++) {
      await service.deliver(new Date(NOW.getTime() + hour * 3_600_000));
    }
    expect(calls).toHaveLength(5);
  });

  test("does not send a notification that was resolved before its delivery", async () => {
    const calls: Request[] = [];
    let drafts = [draft()];
    const service = planned(() => drafts, [webhook(() => 204, calls)]);
    service.tick(NOW);
    drafts = [];
    service.tick(NOW);
    await service.deliver(LATER);
    expect(calls).toHaveLength(0);
  });

  test("is off without a URL and refuses non-http URLs", async () => {
    const off = createWebhookChannel({ url: () => "", secret: () => "" });
    expect(off.isEnabled()).toBe(false);
    const bad = createWebhookChannel({ url: () => "file:///etc/passwd", secret: () => "" });
    await expect(bad.send("{}")).rejects.toThrow("http");
  });
});
