import {
  type CivilDate,
  type PayCycleHalf,
  type PayCycleId,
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
  | "PaidUnverified"
  | "PaidWithProof"
  | "Reconciled";

export interface RecurringTemplateInput {
  id: string;
  name: string;
  type: Extract<TransactionType, "RealExpense" | "Transfer">;
  category: string;
  expectedCents: Cents;
  assignedCycle: PayCycleHalf;
  dueDay: number;
  validFrom: CivilDate;
  validTo: CivilDate | null;
  cadence: "semi_monthly" | "monthly" | "annual";
  dueMonth: number | null; // 1..12 for annual
  isActive: boolean;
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
  status: ObligationStatus;
  hasReceipt: boolean;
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
}

export interface CycleSummary {
  payCycleId: PayCycleId;
  totalCommittedCents: Cents;
  unpaidCommittedCents: Cents;
  quarantinedCents: Cents;
  availableCheckingCents: Cents;
  freeCashCents: Cents;
  remainingDays: number;
  dailyAllowanceCents: Cents;
}

function resolveDueDateInCycle(payCycleId: PayCycleId, dueDay: number): CivilDate {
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
    const status: ObligationStatus = today >= dueDate ? "Due" : "Upcoming";

    result.push({
      templateId: tpl.id,
      payCycleId,
      name: tpl.name,
      type: tpl.type,
      category: tpl.category,
      expectedCents: tpl.expectedCents,
      actualCents: null,
      dueDate,
      status,
      hasReceipt: false,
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

export function computeCycleSummary(input: CycleSummaryInput): CycleSummary {
  let totalCommitted = 0;
  let unpaidCommitted = 0;

  for (const ob of input.obligations) {
    const amount = ob.actualCents ?? ob.expectedCents;
    totalCommitted += amount;
    if (ob.status === "Upcoming" || ob.status === "Due") {
      unpaidCommitted += ob.expectedCents;
    }
  }

  const availableChecking = cents(
    input.checkingBalanceCents - input.quarantinedCents - unpaidCommitted,
  );
  const freeCash = cents(availableChecking - input.discretionarySpentCents);
  const remainingDays = getRemainingDaysInCycle(input.payCycleId, input.today);
  const dailyAllowance = remainingDays > 0 ? cents(Math.round(freeCash / remainingDays)) : cents(0);

  return {
    payCycleId: input.payCycleId,
    totalCommittedCents: cents(totalCommitted),
    unpaidCommittedCents: cents(unpaidCommitted),
    quarantinedCents: input.quarantinedCents,
    availableCheckingCents: availableChecking,
    freeCashCents: freeCash,
    remainingDays,
    dailyAllowanceCents: dailyAllowance,
  };
}
