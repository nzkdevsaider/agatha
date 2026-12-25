import { z } from "zod";
import { lastFourDigits } from "../core/credit-card";
import {
  AccountUpdateSchema,
  BankNameSchema,
  BankRenameSchema,
  CreateAccountInputSchema,
} from "../core/schemas";
import { type AgathaModule, moduleTool, money } from "./types";

export const accountsModule: AgathaModule = {
  id: "accounts",
  tools: ({ catalogService, bankService, proposalService, settingsService }) => [
    moduleTool(
      "list_accounts",
      "Returns every account and card with its internal id, name, type (Checking, Savings, CreditCard), accountNumber (last four digits) and balance. Use it to resolve an account by name.",
      {},
      () => ({
        accounts: catalogService.listAccounts().map((account) => ({
          id: account.id,
          name: account.name,
          type: account.type,
          bank: account.bank,
          accountNumber: lastFourDigits(account.accountNumber),
          balanceCents: account.balanceCents,
          formattedBalance: money(settingsService, account.balanceCents),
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
      "propose_account_changes",
      "Stages ONE proposal with every account and bank change for the user to approve: createAccounts (name, type Checking/Savings/CreditCard, openingBalanceCents, optional bank name, optional accountNumber, dueDay, closingDay), accountUpdates (by accountId: name, bank, accountNumber, dueDay, closingDay, monthlyInterestBps), createBanks (names) and bankRenames (by bankId). A bank named in an account is created automatically. Put all changes of the request in a single call. Nothing changes until the user approves.",
      {
        summary: z.string().trim().min(1).max(240),
        createAccounts: z.array(CreateAccountInputSchema).max(20).default([]),
        accountUpdates: z.array(AccountUpdateSchema).max(50).default([]),
        createBanks: z.array(BankNameSchema).max(20).default([]),
        bankRenames: z.array(BankRenameSchema).max(20).default([]),
      },
      ({ summary, ...data }) => {
        const { proposal } = proposalService.createProposal({
          idempotencyKey: `acc-${crypto.randomUUID()}`,
          source: "ai",
          modelId: "agent",
          summary,
          payload: { action: "update_accounts", data },
        });
        return { stagedProposalId: proposal.id, summary, status: proposal.status };
      },
    ),
  ],
};
