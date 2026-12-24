import {
  type AppNotification,
  type NotificationSeverity,
  renderNotification as renderWith,
} from "../../core/notifications";
import type { I18nContextValue } from "../i18n";
import type { TranslationKey } from "../i18n/en";

export type { NotificationSeverity };

export function renderNotification(
  notification: AppNotification,
  { t, money, date }: Pick<I18nContextValue, "t" | "money" | "date">,
) {
  return renderWith(notification, {
    t: (key, vars) => t(key as TranslationKey, vars),
    money,
    date: (civilDate) => date(civilDate),
  });
}
