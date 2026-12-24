import { and, count, desc, eq, isNotNull, isNull, lte } from "drizzle-orm";
import { type CivilDate, formatCivilDate } from "../core/calendar";
import { conflict, invalid, notFound } from "../core/errors";
import { type AppNotification, type NotificationDraft, SEVERITY_RANK } from "../core/notifications";
import type { AgathaDbHandle } from "../db/client";
import { notificationDeliveries, notifications } from "../db/schema";
import type { NotificationChannel, RenderedNotification } from "./notification-channels/types";

export interface NotificationActionInput {
  today: CivilDate;
  expectedRevision?: number;
}

export interface NotificationSource {
  module: string;
  plan: (today: CivilDate) => NotificationDraft[];
  actions?: Record<
    string,
    (notification: AppNotification, input: NotificationActionInput) => unknown
  >;
}

type Row = typeof notifications.$inferSelect;
type Origin = "planned" | "direct";

const RESOLVED_HISTORY_LIMIT = 100;
const MAX_ATTEMPTS = 5;
const RETRY_BASE_MS = 60_000;
const UNDELIVERED = { deliveredAt: null, readAt: null, resolvedAt: null };

function contentOf(draft: NotificationDraft) {
  return {
    kind: draft.kind,
    severity: draft.severity,
    entityType: draft.entityType,
    entityId: draft.entityId,
    paramsJson: JSON.stringify(draft.params),
    fieldsJson: JSON.stringify(draft.fields),
    actionsJson: JSON.stringify(draft.actions),
    thumbnailUrl: draft.thumbnailUrl ?? null,
  };
}

function viewOf(row: Row): AppNotification {
  const { paramsJson, fieldsJson, actionsJson, origin, createdAt, ...rest } = row;
  return {
    ...rest,
    severity: row.severity as AppNotification["severity"],
    params: JSON.parse(paramsJson),
    fields: JSON.parse(fieldsJson),
    actions: JSON.parse(actionsJson),
  };
}

export class NotificationService {
  private delivering = false;

  constructor(
    private readonly handle: AgathaDbHandle,
    private readonly sources: NotificationSource[],
    private readonly channels: NotificationChannel[],
    private readonly render: (notification: AppNotification) => RenderedNotification,
  ) {}

  tick(now: Date = new Date()): void {
    this.reconcile(now);
    this.release(now);
  }

  emit(draft: NotificationDraft, now: Date = new Date()): void {
    this.put(draft, "direct", now.toISOString());
    this.release(now);
  }

  schedule(draft: NotificationDraft, at: Date): void {
    this.put(draft, "direct", at.toISOString());
  }

  cancel(module: string, key: string): boolean {
    const cancelled = this.handle.db
      .delete(notifications)
      .where(
        and(
          eq(notifications.module, module),
          eq(notifications.key, key),
          isNull(notifications.deliveredAt),
        ),
      )
      .returning({ id: notifications.id })
      .all();
    return cancelled.length > 0;
  }

  list(): AppNotification[] {
    const delivered = () =>
      this.handle.db.select().from(notifications).orderBy(desc(notifications.deliveredAt));
    const active = delivered()
      .where(and(isNotNull(notifications.deliveredAt), isNull(notifications.resolvedAt)))
      .all();
    const history = delivered()
      .where(and(isNotNull(notifications.deliveredAt), isNotNull(notifications.resolvedAt)))
      .limit(RESOLVED_HISTORY_LIMIT)
      .all();
    return [...active, ...history]
      .map(viewOf)
      .sort(
        (a, b) =>
          (b.deliveredAt ?? "").localeCompare(a.deliveredAt ?? "") ||
          SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
          a.key.localeCompare(b.key),
      );
  }

  unreadCount(): number {
    const row = this.handle.db
      .select({ total: count() })
      .from(notifications)
      .where(and(isNotNull(notifications.deliveredAt), isNull(notifications.readAt)))
      .get();
    return row?.total ?? 0;
  }

  markRead(id: string, now: Date = new Date()): void {
    const row = this.find(id);
    if (row.readAt) return;
    this.handle.db
      .update(notifications)
      .set({ readAt: now.toISOString() })
      .where(eq(notifications.id, id))
      .run();
  }

  runAction(
    id: string,
    actionId: string,
    input: { expectedRevision?: number } = {},
    now: Date = new Date(),
  ): { item: AppNotification; result: unknown } {
    const notification = viewOf(this.find(id));
    if (notification.resolvedAt) {
      throw conflict("NOTIFICATION_RESOLVED", "This notification no longer needs an action");
    }
    const action = notification.actions.find((candidate) => candidate.id === actionId);
    const handler = this.sources.find((source) => source.module === notification.module)?.actions?.[
      actionId
    ];
    if (!action || action.href || !handler) {
      throw invalid("NOTIFICATION_ACTION_UNKNOWN", `Unknown notification action ${actionId}`);
    }
    const result = handler(notification, { ...input, today: formatCivilDate(now) });
    this.markRead(id, now);
    this.tick(now);
    return { item: viewOf(this.find(id)), result };
  }

  async deliver(now: Date = new Date()): Promise<void> {
    if (this.delivering) return;
    this.delivering = true;
    try {
      const due = this.handle.db
        .select()
        .from(notificationDeliveries)
        .where(
          and(
            eq(notificationDeliveries.status, "pending"),
            lte(notificationDeliveries.nextAttemptAt, now.toISOString()),
          ),
        )
        .all();
      for (const delivery of due) {
        const channel = this.channels.find((candidate) => candidate.id === delivery.channel);
        if (!channel?.isEnabled()) continue;
        const attempts = delivery.attempts + 1;
        let outcome: { status: string; lastError: string | null; nextAttemptAt: string };
        try {
          const notification = viewOf(this.find(delivery.notificationId));
          if (!notification.resolvedAt) {
            await channel.send(channel.serialize(this.render(notification)));
          }
          const status = notification.resolvedAt ? "skipped" : "sent";
          outcome = { status, lastError: null, nextAttemptAt: delivery.nextAttemptAt };
        } catch (err) {
          outcome = {
            status: attempts >= MAX_ATTEMPTS ? "failed" : "pending",
            lastError: err instanceof Error ? err.message : "Delivery failed",
            nextAttemptAt: new Date(now.getTime() + RETRY_BASE_MS * 2 ** attempts).toISOString(),
          };
        }
        this.handle.db
          .update(notificationDeliveries)
          .set({ ...outcome, attempts })
          .where(
            and(
              eq(notificationDeliveries.notificationId, delivery.notificationId),
              eq(notificationDeliveries.channel, delivery.channel),
            ),
          )
          .run();
      }
    } finally {
      this.delivering = false;
    }
  }

  private find(id: string): Row {
    const row = this.handle.db.select().from(notifications).where(eq(notifications.id, id)).get();
    if (!row?.deliveredAt) {
      throw notFound("NOTIFICATION_NOT_FOUND", `Notification ${id} not found`);
    }
    return row;
  }

  private insert(draft: NotificationDraft, origin: Origin, scheduledFor: string) {
    return this.handle.db.insert(notifications).values({
      ...contentOf(draft),
      ...UNDELIVERED,
      id: `ntf-${crypto.randomUUID()}`,
      module: draft.module,
      key: draft.key,
      origin,
      scheduledFor,
      createdAt: new Date().toISOString(),
    });
  }

  private put(draft: NotificationDraft, origin: Origin, scheduledFor: string): void {
    this.insert(draft, origin, scheduledFor)
      .onConflictDoUpdate({
        target: [notifications.module, notifications.key],
        set: { ...contentOf(draft), ...UNDELIVERED, origin, scheduledFor },
      })
      .run();
  }

  private reconcile(now: Date): void {
    const today = formatCivilDate(now);
    this.handle.sqlite
      .transaction(() => {
        const drafts = this.sources.flatMap((source) => source.plan(today));
        const stale = new Map(
          this.handle.db
            .select()
            .from(notifications)
            .where(eq(notifications.origin, "planned"))
            .all()
            .map((row) => [`${row.module}\n${row.key}`, row]),
        );
        for (const draft of drafts) {
          const id = `${draft.module}\n${draft.key}`;
          const row = stale.get(id);
          stale.delete(id);
          if (row) this.refresh(row, draft);
          else this.insert(draft, "planned", draft.scheduledFor).onConflictDoNothing().run();
        }
        for (const row of stale.values()) this.retire(row, now);
      })
      .immediate();
  }

  private refresh(row: Row, draft: NotificationDraft): void {
    const content = contentOf(draft);
    const changes = row.resolvedAt
      ? { ...content, ...UNDELIVERED, scheduledFor: draft.scheduledFor }
      : {
          ...content,
          scheduledFor: row.deliveredAt ? row.scheduledFor : draft.scheduledFor,
        };
    const unchanged = Object.entries(changes).every(
      ([key, value]) => row[key as keyof Row] === value,
    );
    if (unchanged) return;
    this.handle.db.update(notifications).set(changes).where(eq(notifications.id, row.id)).run();
  }

  private retire(row: Row, now: Date): void {
    if (row.resolvedAt) return;
    if (!row.deliveredAt) {
      this.handle.db.delete(notifications).where(eq(notifications.id, row.id)).run();
      return;
    }
    this.handle.db
      .update(notifications)
      .set({ resolvedAt: now.toISOString(), readAt: row.readAt ?? now.toISOString() })
      .where(eq(notifications.id, row.id))
      .run();
  }

  private release(now: Date): void {
    const instant = now.toISOString();
    this.handle.sqlite
      .transaction(() => {
        const released = this.handle.db
          .update(notifications)
          .set({ deliveredAt: instant })
          .where(
            and(
              isNull(notifications.deliveredAt),
              isNull(notifications.resolvedAt),
              lte(notifications.scheduledFor, instant),
            ),
          )
          .returning({ id: notifications.id })
          .all();
        const enabled = this.channels.filter((channel) => channel.isEnabled());
        const fresh = { status: "pending", attempts: 0, nextAttemptAt: instant, lastError: null };
        for (const { id } of released) {
          for (const channel of enabled) {
            this.handle.db
              .insert(notificationDeliveries)
              .values({ ...fresh, notificationId: id, channel: channel.id })
              .onConflictDoUpdate({
                target: [notificationDeliveries.notificationId, notificationDeliveries.channel],
                set: fresh,
              })
              .run();
          }
        }
      })
      .immediate();
  }
}
