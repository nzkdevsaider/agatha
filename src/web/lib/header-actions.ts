export const HEADER_ACTION_IDS = {
  overflow: "header-overflow",
  search: "header-search",
  notifications: "header-notifications",
  history: "header-history",
} as const;

export function pressHeaderAction(id: string) {
  document.getElementById(id)?.click();
}

export function focusAfterHeaderAction() {
  const overflow = document.getElementById(HEADER_ACTION_IDS.overflow);
  return overflow?.checkVisibility() ? overflow : true;
}
