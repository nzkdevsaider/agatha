import type { notifications as source } from "../en/notifications";

export const notifications: Record<keyof typeof source, string> = {
  "notifications.kind.obligation.prepare": "Prepara el pago de {name}: vence el {date}.",
  "notifications.kind.obligation.expiring":
    "{name} está a punto de vencer: su periodo de gracia termina el {date}.",
  "notifications.kind.obligation.overdue": "{name} ha vencido: su fecha de pago era el {date}.",
  "notifications.kind.card.expired": "{label} está vencida.",
  "notifications.kind.card.overLimit": "La deuda de {label} ({debt}) supera su límite de {limit}.",
  "notifications.severity.critical": "Crítica",
  "notifications.severity.warning": "Advertencia",
  "notifications.severity.info": "Información",
  "notifications.dismiss": "Descartar notificación",
  "notifications.dismissFailed": "No se pudo descartar la notificación.",
};
