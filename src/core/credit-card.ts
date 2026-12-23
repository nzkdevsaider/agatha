import {
  type CivilDate,
  addDays,
  daysBetweenInclusive,
  getPayCycleForDate,
  getPayDayForCycle,
  lastDayOfMonth,
  makeCivilDate,
  parseCivilDate,
} from "./calendar";
import { invalid } from "./errors";
import { type Cents, cents, multiplyBps, subCents } from "./money";

export interface CreditCardCycleInput {
  today: CivilDate;
  closingDay: number; // e.g. 17
  dueDay: number; // e.g. 15
  warningLeadDays?: number; // default 3
}

export interface CreditCardCycleInfo {
  currentStatementStart: CivilDate;
  currentStatementClose: CivilDate;
  nextPaymentDueDate: CivilDate;
  sameDayPaydayCollision: boolean;
  settlementWarningActive: boolean;
  daysUntilDue: number;
}

function clampedDate(year: number, month: number, day: number): CivilDate {
  return makeCivilDate(year, month, Math.min(day, lastDayOfMonth(year, month)));
}

function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const zeroIndexed = year * 12 + (month - 1) + delta;
  return {
    year: Math.floor(zeroIndexed / 12),
    month: (zeroIndexed % 12) + 1,
  };
}

/**
 * Maps a civil date onto the credit card statement cycle (e.g., 18th..17th -> due 15th).
 */
export function computeCreditCardCycleInfo(input: CreditCardCycleInput): CreditCardCycleInfo {
  const { year, month, day } = parseCivilDate(input.today);
  const warningLeadDays = input.warningLeadDays ?? 3;

  // Statement window containing `today`
  let closeYm = { year, month };
  if (day > input.closingDay) {
    closeYm = shiftMonth(year, month, 1);
  }
  const prevCloseYm = shiftMonth(closeYm.year, closeYm.month, -1);
  const prevClose = clampedDate(prevCloseYm.year, prevCloseYm.month, input.closingDay);
  const currentStatementStart = addDays(prevClose, 1);
  const currentStatementClose = clampedDate(closeYm.year, closeYm.month, input.closingDay);

  // Next upcoming payment due date
  let dueYm = { year, month };
  if (day > input.dueDay) {
    dueYm = shiftMonth(year, month, 1);
  }
  const nextPaymentDueDate = clampedDate(dueYm.year, dueYm.month, input.dueDay);
  const daysUntilDue = Math.max(0, daysBetweenInclusive(input.today, nextPaymentDueDate) - 1);

  const sameDayPaydayCollision =
    nextPaymentDueDate === getPayDayForCycle(getPayCycleForDate(nextPaymentDueDate));
  const settlementWarningActive = sameDayPaydayCollision && daysUntilDue <= warningLeadDays;

  return {
    currentStatementStart,
    currentStatementClose,
    nextPaymentDueDate,
    sameDayPaydayCollision,
    settlementWarningActive,
    daysUntilDue,
  };
}

/**
 * Deterministic monthly interest estimate using basis points (200 bps = 2.00% monthly).
 * Accepts positive debt magnitude in cents.
 */
export function estimateMonthlyInterestCents(
  unpaidDebtMagnitudeCents: Cents,
  monthlyInterestBps: number,
): Cents {
  if (unpaidDebtMagnitudeCents <= 0) {
    return cents(0);
  }
  return multiplyBps(unpaidDebtMagnitudeCents, monthlyInterestBps);
}

export function projectedCardDebtCents(cardBalanceCents: Cents): Cents {
  return cents(Math.max(0, -cardBalanceCents));
}

/**
 * Computes statement reconciliation delta: actualBankBalance - projectedBalance.
 * Positive delta indicates unmodeled interest, ITBMS, or bank fees.
 */
export function computeReconciliationDelta(
  projectedDebtCents: Cents,
  actualBankStatementDebtCents: Cents,
): Cents {
  return subCents(actualBankStatementDebtCents, projectedDebtCents);
}

export function lastFourDigits(accountNumber: string | null | undefined): string | null {
  const digits = accountNumber?.replace(/\D/g, "") ?? "";
  return digits.length >= 4 ? digits.slice(-4) : null;
}

export function assertStorableAccountNumber(
  type: string,
  accountNumber: string | null | undefined,
) {
  if (type === "CreditCard" && accountNumber && !/^\d{4}$/.test(accountNumber)) {
    throw invalid(
      "CARD_NUMBER_NOT_ALLOWED",
      "A credit card account keeps only its last four digits",
    );
  }
}

export function cardLabel(bank: string | null, last4: string | null): string {
  return [bank?.trim(), last4 ? `•••• ${last4}` : null].filter(Boolean).join(" ");
}

export function isCardExpired(
  expiryYear: number | null,
  expiryMonth: number | null,
  today: CivilDate,
): boolean {
  if (expiryYear === null) return false;
  const [year, month] = today.split("-").map(Number) as [number, number];
  return expiryYear * 12 + (expiryMonth ?? 12) < year * 12 + month;
}
