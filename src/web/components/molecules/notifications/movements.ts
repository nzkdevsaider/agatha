import type { ProposalPayload, VirtualTentativeMovementView } from "../../../lib/api";

export interface Movement {
  date?: string;
  accountId?: string;
  counterpartyId?: string | null;
  category?: string;
  amountCents?: number;
  description?: string;
}

export interface FieldRow {
  label: string;
  value: string;
  numeric?: boolean;
}

export function movementOfPayload(payload: ProposalPayload | undefined): Movement {
  if (!payload) return {};
  switch (payload.action) {
    case "create_transaction":
      return {
        date: payload.data.occurredOn,
        accountId: payload.data.accountId,
        counterpartyId: payload.data.counterpartyAccountId,
        category: payload.data.category,
        amountCents: payload.data.amountCents,
        description: payload.data.description,
      };
    case "create_transactions": {
      const { transactions } = payload.data;
      const accountIds = new Set(transactions.map((transaction) => transaction.accountId));
      return {
        date: transactions[0]?.occurredOn,
        accountId: accountIds.size === 1 ? transactions[0]?.accountId : undefined,
        category: [...new Set(transactions.map((transaction) => transaction.category))].join(", "),
        amountCents: transactions.reduce(
          (total, transaction) => total + transaction.amountCents,
          0,
        ),
        description: transactions.map((transaction) => transaction.description).join(", "),
      };
    }
    case "pay_obligation":
      return {
        date: payload.data.paidOn,
        accountId: payload.data.accountId,
        counterpartyId: payload.data.counterpartyAccountId,
        amountCents: payload.data.actualCents,
        description: payload.data.notes,
      };
    case "reconcile_credit_card":
      return {
        date: payload.data.statementClosingDate,
        accountId: payload.data.accountId,
        amountCents: payload.data.actualStatementDebtCents,
        description: payload.data.notes,
      };
    case "update_categories":
      return {
        category: [
          ...new Set([
            ...payload.data.renames.map((rename) => rename.name),
            ...payload.data.assignments.map((assignment) => assignment.category),
          ]),
        ].join(", "),
      };
    case "update_accounts":
      return {
        description: [
          ...payload.data.createAccounts.map((account) => account.name),
          ...payload.data.createBanks,
          ...payload.data.bankRenames.map((rename) => rename.name),
        ].join(", "),
      };
  }
}

export function movementOfVirtual(item: VirtualTentativeMovementView): Movement {
  return {
    date: item.dueDate,
    accountId: item.accountId,
    counterpartyId: item.counterpartyAccountId,
    category: item.category,
    amountCents: item.expectedCents,
    description: item.name,
  };
}
