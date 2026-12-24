import type { AppNotification, NotificationAction } from "../../core/notifications";

export interface RenderedNotification {
  id: string;
  module: string;
  kind: string;
  severity: AppNotification["severity"];
  title: string;
  description: string;
  thumbnailUrl: string | null;
  actions: Array<NotificationAction & { label: string }>;
  deliveredAt: string | null;
}

export interface NotificationChannel {
  id: string;
  isEnabled(): boolean;
  serialize(message: RenderedNotification): string;
  send(payload: string): Promise<void>;
}
