import type { CivilDate } from "../core/calendar";
import { type AppNotification, compareNotifications } from "../core/notifications";
import type { AgathaDbHandle } from "../db/client";
import { notificationDismissals } from "../db/schema";

export type NotificationSource = (today: CivilDate) => AppNotification[];

export class NotificationService {
  constructor(
    private readonly handle: AgathaDbHandle,
    private readonly sources: NotificationSource[],
  ) {}

  list(today: CivilDate): AppNotification[] {
    const dismissed = new Set(
      this.handle.db
        .select({ id: notificationDismissals.id })
        .from(notificationDismissals)
        .all()
        .map((row) => row.id),
    );
    return this.sources
      .flatMap((source) => source(today))
      .filter((notification) => !dismissed.has(notification.id))
      .sort(compareNotifications);
  }

  dismiss(id: string): void {
    this.handle.db
      .insert(notificationDismissals)
      .values({ id, dismissedAt: new Date().toISOString() })
      .onConflictDoNothing()
      .run();
  }
}
