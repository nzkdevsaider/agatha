import { invalid } from "./errors";
export type CivilDate = `${number}-${number}-${number}`;
export type PayCycleHalf = "Q15" | "Q30";
export type PayCycleId = `${number}-${number}-${PayCycleHalf}`;

export interface ParsedPayCycle {
  year: number;
  month: number; // 1..12
  half: PayCycleHalf;
}

export interface CycleDateWindow {
  payCycleId: PayCycleId;
  payDay: CivilDate;
  startDate: CivilDate;
  endDate: CivilDate;
  totalDays: number;
}

const PANAMA_OFFSET_MS = -5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function makeCivilDate(year: number, month: number, day: number): CivilDate {
  return `${year}-${pad2(month)}-${pad2(day)}` as CivilDate;
}

export function parseCivilDate(date: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) {
    throw invalid("INVALID_CIVIL_DATE", `Invalid civil date: ${date}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw invalid("INVALID_CIVIL_DATE", `Non-existent civil date: ${date}`);
  }
  return { year, month, day };
}

export function toUtcMs(date: CivilDate): number {
  const { year, month, day } = parseCivilDate(date);
  return Date.UTC(year, month - 1, day);
}

/**
 * Converts a JS Date instant to a Panama (UTC-5, no DST) civil date YYYY-MM-DD.
 */
export function formatCivilDate(instant: Date): CivilDate {
  const panama = new Date(instant.getTime() + PANAMA_OFFSET_MS);
  return makeCivilDate(panama.getUTCFullYear(), panama.getUTCMonth() + 1, panama.getUTCDate());
}

export function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(date: CivilDate, deltaDays: number): CivilDate {
  const next = new Date(toUtcMs(date) + deltaDays * DAY_MS);
  return makeCivilDate(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

export function daysBetweenInclusive(start: CivilDate, end: CivilDate): number {
  const diff = Math.round((toUtcMs(end) - toUtcMs(start)) / DAY_MS);
  return diff + 1;
}

export function parsePayCycleId(id: string): ParsedPayCycle {
  const match = /^(\d{4})-(\d{2})-(Q15|Q30)$/.exec(id);
  if (!match) {
    throw invalid("INVALID_PAY_CYCLE_ID", `Invalid payCycleId: ${id}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const half = match[3] as PayCycleHalf;
  if (month < 1 || month > 12) {
    throw invalid("INVALID_PAY_CYCLE_ID", `Invalid month in payCycleId: ${id}`);
  }
  return { year, month, half };
}

export function formatPayCycleId(year: number, month: number, half: PayCycleHalf): PayCycleId {
  return `${year}-${pad2(month)}-${half}` as PayCycleId;
}

export function nextPayCycle(id: PayCycleId): PayCycleId {
  const { year, month, half } = parsePayCycleId(id);
  if (half === "Q15") {
    return formatPayCycleId(year, month, "Q30");
  }
  if (month === 12) {
    return formatPayCycleId(year + 1, 1, "Q15");
  }
  return formatPayCycleId(year, month + 1, "Q15");
}

export function prevPayCycle(id: PayCycleId): PayCycleId {
  const { year, month, half } = parsePayCycleId(id);
  if (half === "Q30") {
    return formatPayCycleId(year, month, "Q15");
  }
  if (month === 1) {
    return formatPayCycleId(year - 1, 12, "Q30");
  }
  return formatPayCycleId(year, month - 1, "Q30");
}

export function getPayDayForCycle(id: PayCycleId): CivilDate {
  const { year, month, half } = parsePayCycleId(id);
  if (half === "Q15") {
    return makeCivilDate(year, month, 15);
  }
  const day = Math.min(30, lastDayOfMonth(year, month));
  return makeCivilDate(year, month, day);
}

/**
 * Semi-monthly cycle window:
 * - Q15 runs from the 15th through the day before Q30 payday (clamped in February).
 * - Q30 runs from Q30 payday through the 14th of the following month.
 */
export function getCycleDateWindow(id: PayCycleId): CycleDateWindow {
  const payDay = getPayDayForCycle(id);
  const nextPayDay = getPayDayForCycle(nextPayCycle(id));
  const endDate = addDays(nextPayDay, -1);
  return {
    payCycleId: id,
    payDay,
    startDate: payDay,
    endDate,
    totalDays: daysBetweenInclusive(payDay, endDate),
  };
}

export function getPayCycleForDate(date: CivilDate): PayCycleId {
  const { year, month, day } = parseCivilDate(date);
  const q30Day = Math.min(30, lastDayOfMonth(year, month));
  if (day >= q30Day) {
    return formatPayCycleId(year, month, "Q30");
  }
  if (day >= 15) {
    return formatPayCycleId(year, month, "Q15");
  }
  if (month === 1) {
    return formatPayCycleId(year - 1, 12, "Q30");
  }
  return formatPayCycleId(year, month - 1, "Q30");
}

export function getRemainingDaysInCycle(id: PayCycleId, today: CivilDate): number {
  const window = getCycleDateWindow(id);
  if (today <= window.startDate) {
    return window.totalDays;
  }
  if (today > window.endDate) {
    return 0;
  }
  return daysBetweenInclusive(today, window.endDate);
}

/**
 * Shifts Saturday/Sunday nominal paydays to the preceding Friday.
 */
export function resolveEffectiveDepositDate(nominalPayDay: CivilDate): CivilDate {
  const weekday = new Date(toUtcMs(nominalPayDay)).getUTCDay();
  if (weekday === 6) {
    return addDays(nominalPayDay, -1);
  }
  if (weekday === 0) {
    return addDays(nominalPayDay, -2);
  }
  return nominalPayDay;
}
