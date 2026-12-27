import {
  type CivilDate,
  type PayCycleId,
  addDays,
  formatPayCycleId,
  getPayCycleForDate,
  lastDayOfMonth,
  makeCivilDate,
  toUtcMs,
} from "./calendar";
import { isObligationPaid, materializeCycleObligations } from "./cycles";
import { cents } from "./money";

export interface CalendarMonth {
  year: number;
  month: number;
}

export interface CalendarSubscription {
  id: string;
  templateId: string;
  name: string;
  expectedCents: number;
  cadence: "semi_monthly" | "monthly" | "annual";
  dueMonth: number | null;
  assignedCycle: "Q15" | "Q30";
  dueDay: number;
  isActive: boolean;
}

export interface CalendarObligation {
  templateId: string;
  payCycleId: string;
  dueDate: string;
  expectedCents: number;
  actualCents: number | null;
  transactionId: string | null;
  status: string;
}

export interface SubscriptionCharge {
  date: CivilDate;
  subscriptionId: string;
  amountCents: number;
  paid: boolean;
}

export function shiftMonth({ year, month }: CalendarMonth, delta: number): CalendarMonth {
  const index = year * 12 + month - 1 + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export function monthBounds({ year, month }: CalendarMonth) {
  return {
    from: makeCivilDate(year, month, 1),
    to: makeCivilDate(year, month, lastDayOfMonth(year, month)),
  };
}

export function calendarGrid(year: number, month: number): CivilDate[] {
  const { from, to } = monthBounds({ year, month });
  const daysFromMonday = (date: CivilDate) => (new Date(toUtcMs(date)).getUTCDay() + 6) % 7;
  const start = addDays(from, -daysFromMonday(from));
  const end = addDays(to, 6 - daysFromMonday(to));
  const length = (toUtcMs(end) - toUtcMs(start)) / 86_400_000 + 1;
  return Array.from({ length }, (_, index) => addDays(start, index));
}

export function monthCharges({
  year,
  month,
  subscriptions,
  obligations,
  today,
}: CalendarMonth & {
  subscriptions: readonly CalendarSubscription[];
  obligations: readonly CalendarObligation[];
  today: CivilDate;
}): SubscriptionCharge[] {
  const { from, to } = monthBounds({ year, month });
  const inMonth = (date: string) => date >= from && date <= to;
  const byTemplate = new Map(subscriptions.map((item) => [item.templateId, item]));
  const recorded = new Set<string>();
  const charges: SubscriptionCharge[] = [];

  for (const obligation of obligations) {
    const subscription = byTemplate.get(obligation.templateId);
    if (!subscription) continue;
    recorded.add(`${obligation.templateId} ${obligation.payCycleId}`);
    if (!inMonth(obligation.dueDate)) continue;
    charges.push({
      date: obligation.dueDate as CivilDate,
      subscriptionId: subscription.id,
      amountCents: obligation.actualCents ?? obligation.expectedCents,
      paid: isObligationPaid(obligation),
    });
  }

  const templates = subscriptions.map((item) => ({
    ...item,
    id: item.templateId,
    type: "RealExpense" as const,
    category: "",
    expectedCents: cents(item.expectedCents),
    validFrom: "0001-01-01" as CivilDate,
    validTo: null,
  }));
  const previous = shiftMonth({ year, month }, -1);
  const cycles: PayCycleId[] = [
    formatPayCycleId(previous.year, previous.month, "Q30"),
    formatPayCycleId(year, month, "Q15"),
    formatPayCycleId(year, month, "Q30"),
  ];
  const currentCycle = getPayCycleForDate(today);

  for (const cycle of cycles.filter((id) => id >= currentCycle)) {
    for (const item of materializeCycleObligations(templates, cycle, today)) {
      const subscription = byTemplate.get(item.templateId);
      if (!subscription || recorded.has(`${item.templateId} ${cycle}`)) continue;
      if (!inMonth(item.dueDate)) continue;
      charges.push({
        date: item.dueDate,
        subscriptionId: subscription.id,
        amountCents: item.expectedCents,
        paid: false,
      });
    }
  }

  return charges.sort((a, b) => a.date.localeCompare(b.date));
}
