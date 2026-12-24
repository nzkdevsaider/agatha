import { type AgathaModule, moduleTool } from "./types";

export const notificationsModule: AgathaModule = {
  id: "notifications",
  settings: [{ key: "notifications.webhookUrl", type: "text", default: "", maxLength: 500 }],
  tools: ({ notificationService }) => [
    moduleTool(
      "list_notifications",
      "Returns the active notifications emitted by every module (upcoming, tentative, expiring and overdue obligations, expired or over-limit cards, pending proposals), newest first. Notifications that no longer need attention are not listed.",
      {},
      () => {
        notificationService.tick();
        return {
          notifications: notificationService
            .list()
            .filter((item) => !item.resolvedAt)
            .slice(0, 25)
            .map(({ id, module, kind, severity, entityType, entityId, params, ...item }) => ({
              id,
              module,
              kind,
              severity,
              entityType,
              entityId,
              params,
              read: item.readAt !== null,
              deliveredAt: item.deliveredAt,
            })),
        };
      },
    ),
  ],
};
