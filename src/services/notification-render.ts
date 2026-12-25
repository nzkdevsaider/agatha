import { isLocale } from "../core/locales";
import { cents, formatMoney } from "../core/money";
import { type AppNotification, renderNotification } from "../core/notifications";
import { notifications as en } from "../web/i18n/en/notifications";
import { notifications as es } from "../web/i18n/es/notifications";
import type { RenderedNotification } from "./notification-channels/types";

const DICTIONARIES: Record<string, Record<string, string>> = { en, es };

export function renderForChannel(
  notification: AppNotification,
  locale: string,
  currency: string,
): RenderedNotification {
  const dictionary = DICTIONARIES[isLocale(locale) ? locale : "en"] as Record<string, string>;
  const rendered = renderNotification(notification, {
    t: (key, vars) =>
      Object.entries(vars ?? {}).reduce(
        (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
        dictionary[key] ?? key,
      ),
    money: (amount) => formatMoney(cents(amount), currency),
    date: (civilDate) => civilDate,
  });
  const { id, module, kind, severity, thumbnailUrl, deliveredAt } = notification;
  return { id, module, kind, severity, thumbnailUrl, deliveredAt, ...rendered };
}
