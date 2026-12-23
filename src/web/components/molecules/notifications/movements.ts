import type { I18nContextValue } from "../../../i18n";
import type { ProposalPayload, ProposalView, VirtualTentativeMovementView } from "../../../lib/api";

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

type Formatters = Pick<I18nContextValue, "t" | "date" | "money">;

type BatchTransaction = Extract<
  ProposalPayload,
  { action: "create_transactions" }
>["data"]["transactions"][number];

export function describeMovement(
  movement: Movement,
  { t, date, money }: Formatters,
  accountName: (id: string) => string,
  sourceLabel?: string,
): FieldRow[] {
  const rows: FieldRow[] = [];
  if (movement.date) {
    rows.push({ label: t("bell.field.date"), value: date(movement.date), numeric: true });
  }
  if (movement.accountId) {
    rows.push({ label: t("bell.field.account"), value: accountName(movement.accountId) });
  }
  if (movement.counterpartyId) {
    rows.push({ label: t("bell.field.toAccount"), value: accountName(movement.counterpartyId) });
  }
  if (movement.category) {
    rows.push({ label: t("bell.field.category"), value: movement.category });
  }
  if (movement.amountCents !== undefined) {
    rows.push({ label: t("bell.field.amount"), value: money(movement.amountCents), numeric: true });
  }
  if (movement.description) {
    rows.push({ label: t("bell.field.description"), value: movement.description });
  }
  if (sourceLabel) rows.push({ label: t("bell.field.source"), value: sourceLabel });
  return rows;
}

export function describeBatch(
  transactions: BatchTransaction[],
  { t, date, money }: Formatters,
  accountName: (id: string) => string,
): FieldRow[] {
  const rows = transactions.map((transaction, index) => ({
    label: `#${index + 1}`,
    value: [
      date(transaction.occurredOn),
      accountName(transaction.accountId),
      transaction.counterpartyAccountId && accountName(transaction.counterpartyAccountId),
      transaction.description,
      transaction.category,
      money(transaction.amountCents),
    ]
      .filter(Boolean)
      .join(" · "),
    numeric: true,
  }));
  const total = transactions.reduce((sum, transaction) => sum + transaction.amountCents, 0);
  return [...rows, { label: t("ai.batchTotal"), value: money(total), numeric: true }];
}

export function describeBalances(
  preview: ProposalView["preview"],
  { t, money }: Formatters,
  accountName: (id: string) => string,
): string[] {
  if (!preview) return [];
  return Object.keys(preview.deltaBalances)
    .filter((id) => preview.deltaBalances[id] !== 0)
    .map((id) =>
      t("bell.balanceChange", {
        name: accountName(id),
        before: money(preview.beforeBalances[id] ?? 0),
        after: money(preview.afterBalances[id] ?? 0),
      }),
    );
}
