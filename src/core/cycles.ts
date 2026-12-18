import {
  type CivilDate,
  type PayCycleHalf,
  type PayCycleId,
  daysBetweenInclusive,
  getCycleDateWindow,
  getRemainingDaysInCycle,
  lastDayOfMonth,
  makeCivilDate,
  parsePayCycleId,
} from "./calendar";
import type { TransactionType } from "./ledger";
import { type Cents, addCents, cents, subCents } from "./money";

export type ObligationStatus =
  | "Upcoming"
  | "Due"
  | "GracePeriod"
  | "Overdue"
  | "PaidUnverified"
  | "PaidWithProof"
  | "Reconciled";

export function isUnpaidObligationStatus(status: ObligationStatus): boolean {
  return (
    status === "Upcoming" || status === "Due" || status === "GracePeriod" || status === "Overdue"
  );
}

export function isObligationPaid(row: { transactionId: string | null; status: string }): boolean {
  return row.transactionId !== null || !isUnpaidObligationStatus(row.status as ObligationStatus);
}

export interface DeadlineEvaluationInput {
  dueDate: CivilDate;
  maxGraceDays: number;
  today: CivilDate;
  isPaid: boolean;
  hasReceipt: boolean;
  isReconciled?: boolean;
}

export interface DeadlineEvaluationResult {
  status: ObligationStatus;
  graceDaysRemaining: number | null;
}

export function evaluateObligationDeadline(
  input: DeadlineEvaluationInput,
): DeadlineEvaluationResult {
  if (input.isPaid) {
    const status: ObligationStatus = input.isReconciled
      ? "Reconciled"
      : input.hasReceipt
        ? "PaidWithProof"
        : "PaidUnverified";
    return { status, graceDaysRemaining: null };
  }

  if (input.today < input.dueDate) {
    return { status: "Upcoming", graceDaysRemaining: null };
  }

  if (input.today === input.dueDate) {
    return { status: "Due", graceDaysRemaining: null };
  }

  const maxGrace = Math.max(0, Math.trunc(input.maxGraceDays));
  const daysPastDue = daysBetweenInclusive(input.dueDate, input.today) - 1;
  if (maxGrace > 0 && daysPastDue <= maxGrace) {
    return {
      status: "GracePeriod",
      graceDaysRemaining: maxGrace - daysPastDue,
    };
  }

  return { status: "Overdue", graceDaysRemaining: null };
}

export interface RecurringTemplateInput {
  id: string;
  name: string;
  type: Extract<TransactionType, "RealExpense" | "Transfer">;
  category: string;
  expectedCents: Cents;
  assignedCycle: PayCycleHalf;
  dueDay: number;
  maxGraceDays?: number;
  validFrom: CivilDate;
  validTo: CivilDate | null;
  cadence: "semi_monthly" | "monthly" | "annual";
  dueMonth: number | null; // 1..12 for annual
  isActive: boolean;
  fundedSeparately?: boolean;
}

export interface MaterializedObligation {
  templateId: string;
  payCycleId: PayCycleId;
  name: string;
  type: Extract<TransactionType, "RealExpense" | "Transfer">;
  category: string;
  expectedCents: Cents;
  actualCents: Cents | null;
  dueDate: CivilDate;
  maxGraceDays: number;
  graceDaysRemaining: number | null;
  status: ObligationStatus;
  hasReceipt: boolean;
  fundedSeparately?: boolean;
}

export interface CarryoverAllocationInput {
  payCycleId: PayCycleId;
  today: CivilDate;
  actualDepositCents: Cents;
  expectedCurrentCycleNetCents: Cents;
  expectedNextCycleReserveCents: Cents;
  releaseDate: CivilDate;
}

export interface CarryoverAllocationResult {
  payCycleId: PayCycleId;
  currentCycleFundingCents: Cents;
  quarantinedReserveCents: Cents;
  surplusCents: Cents;
  shortfallCents: Cents;
  isLocked: boolean;
  releaseDate: CivilDate;
}

export interface CycleSummaryInput {
  payCycleId: PayCycleId;
  today: CivilDate;
  checkingBalanceCents: Cents;
  obligations: readonly MaterializedObligation[];
  quarantinedCents: Cents;
  discretionarySpentCents: Cents;
  priorCycleUnpaidCents?: Cents;
}

export interface CycleSummary {
  payCycleId: PayCycleId;
  totalCommittedCents: Cents;
  unpaidCommittedCents: Cents;
  priorCycleUnpaidCents: Cents;
  quarantinedCents: Cents;
  availableCheckingCents: Cents;
  freeCashCents: Cents;
  remainingDays: number;
  dailyAllowanceCents: Cents;
}

const Q15_DUE_DAYS: readonly number[] = Array.from({ length: 17 }, (_, index) => 15 + index);
const Q30_DUE_DAYS: readonly number[] = [
  30,
  31,
  ...Array.from({ length: 14 }, (_, index) => 1 + index),
];

export function allowedDueDays(cycle: PayCycleHalf): readonly number[] {
  return cycle === "Q15" ? Q15_DUE_DAYS : Q30_DUE_DAYS;
}

export function resolveDueDateInCycle(payCycleId: PayCycleId, dueDay: number): CivilDate {
  const { year, month, half } = parsePayCycleId(payCycleId);
  if (half === "Q30" && dueDay < 15) {
    const nextYear = month === 12 ? year + 1 : year;
    const nextMonth = month === 12 ? 1 : month + 1;
    const clampedDay = Math.min(dueDay, lastDayOfMonth(nextYear, nextMonth));
    return makeCivilDate(nextYear, nextMonth, clampedDay);
  }
  const clampedDay = Math.min(dueDay, lastDayOfMonth(year, month));
  return makeCivilDate(year, month, clampedDay);
}

export function materializeCycleObligations(
  templates: readonly RecurringTemplateInput[],
  payCycleId: PayCycleId,
  today: CivilDate,
): MaterializedObligation[] {
  const { month, half } = parsePayCycleId(payCycleId);
  const window = getCycleDateWindow(payCycleId);
  const result: MaterializedObligation[] = [];

  for (const tpl of templates) {
    if (!tpl.isActive) continue;
    if (tpl.assignedCycle !== half) continue;
    if (tpl.validFrom > window.endDate) continue;
    if (tpl.validTo !== null && tpl.validTo < window.startDate) continue;
    if (tpl.cadence === "annual" && tpl.dueMonth !== month) continue;

    const dueDate = resolveDueDateInCycle(payCycleId, tpl.dueDay);
    const maxGraceDays = Math.max(0, Math.trunc(tpl.maxGraceDays ?? 0));
    const evaluation = evaluateObligationDeadline({
      dueDate,
      maxGraceDays,
      today,
      isPaid: false,
      hasReceipt: false,
    });

    result.push({
      templateId: tpl.id,
      payCycleId,
      name: tpl.name,
      type: tpl.type,
      category: tpl.category,
      expectedCents: tpl.expectedCents,
      actualCents: null,
      dueDate,
      maxGraceDays,
      graceDaysRemaining: evaluation.graceDaysRemaining,
      status: evaluation.status,
      hasReceipt: false,
      ...(tpl.fundedSeparately && { fundedSeparately: true }),
    });
  }

  return result;
}

export function computeCarryoverAllocation(
  input: CarryoverAllocationInput,
): CarryoverAllocationResult {
  const requiredTotal = addCents(
    input.expectedCurrentCycleNetCents,
    input.expectedNextCycleReserveCents,
  );
  const isLocked = input.today < input.releaseDate;

  if (input.actualDepositCents < requiredTotal) {
    const currentFunding = cents(
      Math.min(input.actualDepositCents, input.expectedCurrentCycleNetCents),
    );
    const remainingForReserve = subCents(input.actualDepositCents, currentFunding);
    const quarantined = isLocked ? remainingForReserve : cents(0);
    return {
      payCycleId: input.payCycleId,
      currentCycleFundingCents: currentFunding,
      quarantinedReserveCents: quarantined,
      surplusCents: cents(0),
      shortfallCents: subCents(requiredTotal, input.actualDepositCents),
      isLocked,
      releaseDate: input.releaseDate,
    };
  }

  const surplus = subCents(input.actualDepositCents, requiredTotal);
  return {
    payCycleId: input.payCycleId,
    currentCycleFundingCents: input.expectedCurrentCycleNetCents,
    quarantinedReserveCents: isLocked ? input.expectedNextCycleReserveCents : cents(0),
    surplusCents: surplus,
    shortfallCents: cents(0),
    isLocked,
    releaseDate: input.releaseDate,
  };
}

function dailyAllowanceFor(freeCash: Cents, remainingDays: number): Cents {
  return remainingDays > 0 ? cents(Math.round(freeCash / remainingDays)) : cents(0);
}

export function assessSpending(input: {
  freeCashCents: Cents;
  remainingDays: number;
  amountCents: Cents;
}) {
  const freeCashAfter = cents(input.freeCashCents - input.amountCents);
  return {
    amountCents: input.amountCents,
    freeCashBeforeCents: input.freeCashCents,
    freeCashAfterCents: freeCashAfter,
    dailyAllowanceBeforeCents: dailyAllowanceFor(input.freeCashCents, input.remainingDays),
    dailyAllowanceAfterCents: dailyAllowanceFor(freeCashAfter, input.remainingDays),
    fitsInFreeCash: freeCashAfter >= 0,
  };
}

export function computeCycleSummary(input: CycleSummaryInput): CycleSummary {
  let totalCommitted = 0;
  let unpaidCommitted = 0;

  for (const ob of input.obligations) {
    const amount = ob.actualCents ?? ob.expectedCents;
    totalCommitted += amount;
    if (isUnpaidObligationStatus(ob.status) && !ob.fundedSeparately) {
      unpaidCommitted += ob.expectedCents;
    }
  }

  const priorCycleUnpaid = input.priorCycleUnpaidCents ?? cents(0);
  const availableChecking = cents(
    input.checkingBalanceCents - input.quarantinedCents - unpaidCommitted - priorCycleUnpaid,
  );
  // checkingBalanceCents already reflects all posted discretionary expenses,
  // so freeCash equals availableChecking without double-subtracting discretionarySpentCents.
  const freeCash = availableChecking;
  const remainingDays = getRemainingDaysInCycle(input.payCycleId, input.today);
  const dailyAllowance = dailyAllowanceFor(freeCash, remainingDays);

  return {
    payCycleId: input.payCycleId,
    totalCommittedCents: cents(totalCommitted),
    unpaidCommittedCents: cents(unpaidCommitted),
    priorCycleUnpaidCents: priorCycleUnpaid,
    quarantinedCents: input.quarantinedCents,
    availableCheckingCents: availableChecking,
    freeCashCents: freeCash,
    remainingDays,
    dailyAllowanceCents: dailyAllowance,
  };
}
