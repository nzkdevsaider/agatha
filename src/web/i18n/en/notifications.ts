export const notifications = {
  "notifications.kind.obligation.prepare": "Get ready to pay {name}: due on {date}.",
  "notifications.kind.obligation.expiring":
    "{name} is about to expire: its grace period ends on {date}.",
  "notifications.kind.obligation.overdue": "{name} is overdue: it was due on {date}.",
  "notifications.kind.card.expired": "{label} has expired.",
  "notifications.kind.card.overLimit": "{label} debt of {debt} is above its {limit} limit.",
  "notifications.severity.critical": "Critical",
  "notifications.severity.warning": "Warning",
  "notifications.severity.info": "Info",
  "notifications.dismiss": "Dismiss notification",
  "notifications.dismissFailed": "The notification could not be dismissed.",
} as const;
