import { type AgathaModule, moduleTool, usd } from "./types";

export const accountsModule: AgathaModule = {
  id: "accounts",
  tools: ({ catalogService }) => [
    moduleTool(
      "list_accounts",
      "Returns every account and card with its internal id, name, type (Checking, Savings, CreditCard), last4 and balance. Use it to resolve an account by name.",
      {},
      () => ({
        accounts: catalogService.listAccounts().map((account) => ({
          id: account.id,
          name: account.name,
          type: account.type,
          bank: account.bank,
          last4: account.last4,
          balanceCents: account.balanceCents,
          formattedBalanceUsd: usd(account.balanceCents),
          dueDay: account.dueDay,
          closingDay: account.closingDay,
        })),
      }),
    ),
  ],
};
