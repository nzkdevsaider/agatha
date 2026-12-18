export const METRIC_IDS = [
  "freeCash",
  "dailyAllowance",
  "remainingDays",
  "committed",
  "unpaidCommitted",
  "cash",
  "cardDebt",
  "netPosition",
  "netWorthChange",
  "leaks",
] as const;

export type MetricId = (typeof METRIC_IDS)[number];
