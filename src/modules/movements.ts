import { QueryTransactionsFilterSchema } from "../core/schemas";
import { type AgathaModule, moduleTool } from "./types";

export const movementsModule: AgathaModule = {
  id: "movements",
  tools: ({ queryService }) => [
    moduleTool(
      "query_transactions",
      "Returns ledger transactions, newest first, at most 50 per page. Filter by cycle, account, category, type, date range (from, to) or text (q).",
      QueryTransactionsFilterSchema.shape,
      (filter) => queryService.queryTransactions(filter),
    ),
  ],
};
