import { type CivilDate, formatCivilDate } from "../core/calendar";
import { CivilDateSchema } from "../core/schemas";
import { type AgathaModule, moduleTool } from "./types";

export const notificationsModule: AgathaModule = {
  id: "notifications",
  tools: ({ notificationService }) => [
    moduleTool(
      "list_notifications",
      "Returns the active notifications emitted by every module (upcoming, tentative, expiring and overdue obligations, expired or over-limit cards, pending proposals), most severe first. Dismissed notifications are not listed.",
      { today: CivilDateSchema.optional() },
      ({ today }) => ({
        notifications: notificationService.list(
          (today as CivilDate | undefined) ?? formatCivilDate(new Date()),
        ),
      }),
    ),
  ],
};
