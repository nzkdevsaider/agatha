import { type CivilDate, type PayCycleId, nextPayCycle } from "./calendar";
import {
  type ObligationStatus,
  type RecurringTemplateInput,
  materializeCycleObligations,
} from "./cycles";
import { type Cents, cents, subCents } from "./money";

export type LeakCode =
  | "FREE_CASH_OVERSPENT"
  | "STATEMENT_VARIANCE"
  | "BILL_CREEP"
  | "MISSING_RECEIPT";

export interface LeakSignal {
  code: LeakCode;
  severity: "warning" | "critical";
  amountCents: Cents;
  message: string;
  entityId?: string;
}

export interface LeakObligationInput {
  id: string;
  name: string;
  expectedCents: Cents;
  actualCents: Cents | null;
  status: ObligationStatus;
  hasReceipt: boolean;
}

export interface LeakDetectionInput {
  freeCashCents: Cents;
  statementDeltaCents: Cents;
  obligations: readonly LeakObligationInput[];
}

export function detectLeaks(input: LeakDetectionInput): LeakSignal[] {
  const leaks: LeakSignal[] = [];

  if (input.freeCashCents < 0) {
    leaks.push({
      code: "FREE_CASH_OVERSPENT",
      severity: "critical",
      amountCents: cents(Math.abs(input.freeCashCents)),
      message: "Discretionary spending exceeded remaining cycle Free Cash.",
    });
  }

  if (input.statementDeltaCents > 0) {
    leaks.push({
      code: "STATEMENT_VARIANCE",
      severity: "warning",
      amountCents: input.statementDeltaCents,
      message: "Bank statement debt exceeded projected balance (interest, ITBMS, or bank fees).",
    });
  }

  for (const ob of input.obligations) {
    if (ob.actualCents !== null && ob.actualCents > ob.expectedCents) {
      leaks.push({
        code: "BILL_CREEP",
        severity: "warning",
        amountCents: subCents(ob.actualCents, ob.expectedCents),
        message: `${ob.name} exceeded baseline template amount.`,
        entityId: ob.id,
      });
    }
    if (ob.status === "PaidUnverified" && !ob.hasReceipt) {
      leaks.push({
        code: "MISSING_RECEIPT",
        severity: "warning",
        amountCents: ob.actualCents ?? ob.expectedCents,
        message: `${ob.name} is marked paid without an attached receipt.`,
        entityId: ob.id,
      });
    }
  }

  return leaks;
}

export interface ForecastCycleRow {
  payCycleId: PayCycleId;
  expectedIncomeCents: Cents;
  expectedCommittedCents: Cents;
  projectedFreeCashCents: Cents;
  obligationCount: number;
}

export function buildRollingForecast(params: {
  startCycleId: PayCycleId;
  cyclesCount: number;
  today: CivilDate;
  expectedNetIncomePerCycleCents: Cents;
  templates: readonly RecurringTemplateInput[];
}): ForecastCycleRow[] {
  const rows: ForecastCycleRow[] = [];
  let cursor = params.startCycleId;

  for (let i = 0; i < params.cyclesCount; i++) {
    const obligations = materializeCycleObligations(params.templates, cursor, params.today);
    let committed = 0;
    for (const ob of obligations) {
      if (!ob.fundedSeparately) committed += ob.expectedCents;
    }
    const committedCents = cents(committed);
    rows.push({
      payCycleId: cursor,
      expectedIncomeCents: params.expectedNetIncomePerCycleCents,
      expectedCommittedCents: committedCents,
      projectedFreeCashCents: subCents(params.expectedNetIncomePerCycleCents, committedCents),
      obligationCount: obligations.length,
    });
    cursor = nextPayCycle(cursor);
  }

  return rows;
}
