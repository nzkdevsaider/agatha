import type { TranslationKey } from "../../../i18n/en";

const TOOL_LABELS: Record<string, TranslationKey> = {
  list_accounts: "ai.tool.balances",
  list_banks: "ai.tool.balances",
  get_cycle_summary: "ai.tool.balances",
  query_transactions: "ai.tool.movements",
  get_projection: "ai.tool.projection",
  check_spending: "ai.tool.projection",
  get_leak_report: "ai.tool.leaks",
  list_obligations: "ai.tool.obligations",
  list_obligation_history: "ai.tool.obligations",
  list_cards: "ai.tool.obligations",
  list_subscriptions: "ai.tool.obligations",
  list_categories: "ai.tool.categories",
  describe_dashboard: "ai.tool.dashboardRead",
  set_dashboard_layout: "ai.tool.dashboardChanged",
  undo_dashboard_layout: "ai.tool.dashboardChanged",
  reset_dashboard_layout: "ai.tool.dashboardChanged",
  propose_mutation: "ai.tool.prepared",
  propose_category_changes: "ai.tool.prepared",
  propose_account_changes: "ai.tool.prepared",
};

export function toolLabelKeys(tools: string[] = []): TranslationKey[] {
  return [...new Set(tools.map((tool) => TOOL_LABELS[tool] ?? "ai.tool.other"))];
}
