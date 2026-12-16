import { BankNameSchema } from "../core/schemas";
import { type AgathaModule, moduleTool, usd } from "./types";

const AI_ACTOR = "ai:agent";

export const accountsModule: AgathaModule = {
  id: "accounts",
  tools: ({ catalogService, bankService }) => [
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
    moduleTool(
      "list_banks",
      "Returns the bank catalog with how many accounts and cards use each one. Check it before naming a bank so you reuse an existing name.",
      {},
      () => ({ banks: bankService.list() }),
    ),
    moduleTool(
      "create_bank",
      "Creates a bank by name. If a bank with that name (ignoring case) already exists it is returned instead, with created=false.",
      { name: BankNameSchema },
      ({ name }) => bankService.create(name, AI_ACTOR),
    ),
  ],
};
