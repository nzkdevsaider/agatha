import { type Movement, movementOfPayload as movementOfStored } from "../../../../core/movement";
import type { ProposalPayload as StoredPayload } from "../../../../core/schemas";
import type { I18nContextValue } from "../../../i18n";
import type { ProposalPayload, ProposalView } from "../../../lib/api";

export interface FieldRow {
  label: string;
  value: string;
  numeric?: boolean;
}

export type { Movement };

export const movementOfPayload = (payload: ProposalPayload | undefined) =>
  movementOfStored(payload as StoredPayload | undefined);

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
