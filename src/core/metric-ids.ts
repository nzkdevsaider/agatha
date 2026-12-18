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

export const DATASET_IDS = [
  "forecast",
  "obligations",
  "unpaidObligations",
  "previousUnpaidObligations",
  "accounts",
  "cards",
  "leaks",
  "netWorth",
  "spendingByCategory",
] as const;

export type DatasetId = (typeof DATASET_IDS)[number];
