import { QueryTransactionsFilterSchema } from "../core/schemas";
import { type AgathaModule, moduleTool } from "./types";

export const movementsModule: AgathaModule = {
  id: "movements",
  tools: ({ queryService }) => [
    moduleTool(
      "query_transactions",
      "Returns ledger transactions, newest first, at most 50 per page. Filter by cycle, account, category, bank, type, date range (from, to) or text (q). bank matches the bank of the movement's account (name, ignoring case); use __none__ for movements whose account has no bank.",
      QueryTransactionsFilterSchema.shape,
      (filter) => queryService.queryTransactions(filter),
    ),
  ],
};
