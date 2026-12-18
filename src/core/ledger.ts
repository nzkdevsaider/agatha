import type { CivilDate, PayCycleId } from "./calendar";
import { invalid } from "./errors";
import { type Cents, addCents, cents } from "./money";

export type TransactionType = "Income" | "RealExpense" | "Transfer" | "ReconciliationAdjustment";

export interface LedgerEntryInput {
  id: string;
  accountId: string;
  type: TransactionType;
  amountCents: Cents;
  occurredOn: CivilDate;
  postedOn: CivilDate;
  payCycleId: PayCycleId;
  transferGroupId: string | null;
}

export interface TransferLegInput {
  accountId: string;
  amountCents: Cents;
}

/**
 * Validates that a Transfer consists of at least two legs across accounts whose signed sum is 0.
 */
export function validateTransferLegs(legs: readonly TransferLegInput[]): void {
  if (legs.length < 2) {
    throw invalid("INVALID_TRANSFER", "Transfer requires at least two legs");
  }
  let sum = 0;
  for (const leg of legs) {
    if (leg.amountCents === 0) {
      throw invalid("INVALID_TRANSFER", "Transfer leg cannot have zero amount");
    }
    sum += leg.amountCents;
  }
  if (sum !== 0) {
    throw invalid("INVALID_TRANSFER", `Transfer legs must sum to 0 cents, got ${sum}`);
  }
}

export interface TransactionLegsInput {
  type: TransactionType;
  accountId: string;
  counterpartyAccountId?: string | null;
  amountCents: number;
}

export function computeTransactionLegs(input: TransactionLegsInput): TransferLegInput[] {
  const magnitude = Math.abs(input.amountCents);
  if (input.type === "Transfer") {
    if (!input.counterpartyAccountId) {
      throw invalid("TRANSFER_COUNTERPARTY_REQUIRED", "Transfer requires counterpartyAccountId");
    }
    if (input.counterpartyAccountId === input.accountId) {
      throw invalid("TRANSFER_SAME_ACCOUNT", "Transfer accounts must be distinct");
    }
    const legs = [
      { accountId: input.accountId, amountCents: cents(-magnitude) },
      { accountId: input.counterpartyAccountId, amountCents: cents(magnitude) },
    ];
    validateTransferLegs(legs);
    return legs;
  }
  const signed =
    input.type === "RealExpense"
      ? -magnitude
      : input.type === "Income"
        ? magnitude
        : input.amountCents;
  return [{ accountId: input.accountId, amountCents: cents(signed) }];
}

/**
 * Computes physical account balances deterministically from opening balances + ledger entries.
 */
export function computeAccountBalances(
  openingBalances: Readonly<Record<string, Cents>>,
  entries: readonly LedgerEntryInput[],
): Record<string, Cents> {
  const balances: Record<string, Cents> = {};
  for (const [accountId, opening] of Object.entries(openingBalances)) {
    balances[accountId] = opening;
  }
  for (const entry of entries) {
    const prev = balances[entry.accountId] ?? cents(0);
    balances[entry.accountId] = addCents(prev, entry.amountCents);
  }
  return balances;
}

export function computeNetWorthByCycle(
  accounts: ReadonlyArray<{ id: string; type: string; openingBalanceCents: Cents }>,
  entries: readonly LedgerEntryInput[],
  cycleIds: readonly PayCycleId[],
): Array<{ payCycleId: PayCycleId; netWorthCents: Cents }> {
  const opening = Object.fromEntries(
    accounts.map((account) => [account.id, account.openingBalanceCents]),
  );
  return cycleIds.map((payCycleId) => {
    const balances = computeAccountBalances(
      opening,
      entries.filter((entry) => entry.payCycleId <= payCycleId),
    );
    let netWorth = 0;
    for (const account of accounts) {
      const balance = balances[account.id] ?? 0;
      if (account.type === "Checking" || account.type === "Savings") netWorth += balance;
      if (account.type === "CreditCard") netWorth -= Math.max(0, -balance);
    }
    return { payCycleId, netWorthCents: cents(netWorth) };
  });
}

/**
 * Verifies that every transfer group present in the ledger sums to zero.
 */
export function assertLedgerInvariants(entries: readonly LedgerEntryInput[]): void {
  const transferGroups = new Map<string, number>();
  for (const entry of entries) {
    if (entry.type === "Transfer") {
      if (!entry.transferGroupId) {
        throw new Error(`Transfer entry ${entry.id} is missing transferGroupId`);
      }
      transferGroups.set(
        entry.transferGroupId,
        (transferGroups.get(entry.transferGroupId) ?? 0) + entry.amountCents,
      );
    }
  }
  for (const [groupId, sum] of transferGroups.entries()) {
    if (sum !== 0) {
      throw new Error(`Transfer group ${groupId} does not sum to zero (${sum} cents)`);
    }
  }
}
