import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { useResource } from "@/hooks/use-resource";
import { useI18n } from "@/i18n";
import { type SubscriptionView, api } from "@/lib/api";
import { motion } from "motion/react";
import { useCallback, useState } from "react";
import { formatCivilDate, parseCivilDate } from "../../../../core/calendar";
import {
  type CalendarMonth,
  monthBounds,
  monthCharges,
  shiftMonth,
} from "../../../../core/subscription-calendar";
import { SubscriptionCalendar } from "./SubscriptionCalendar";
import { UpcomingCharges } from "./UpcomingCharges";

export function CalendarView({
  subscriptions,
  onSelect,
}: {
  subscriptions: SubscriptionView[];
  onSelect: (subscription: SubscriptionView) => void;
}) {
  const { t, date, money } = useI18n();
  const today = formatCivilDate(new Date());
  const [requested, setRequested] = useState<CalendarMonth>(() => parseCivilDate(today));
  const { year, month } = requested;

  const fetchMonth = useCallback(async () => {
    const history = await api.getObligationHistory({
      ...monthBounds({ year, month }),
      limit: 100,
    });
    return { month: { year, month }, obligations: history.items };
  }, [year, month]);
  const { data, error } = useResource(fetchMonth, t("subscriptions.loadFailed"));

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }
  if (!data) return <Skeleton className="mx-auto h-96 w-full max-w-md rounded-2xl" />;

  const shown = data.month;
  const charges = monthCharges({
    ...shown,
    subscriptions,
    obligations: data.obligations,
    today,
  });
  const current = parseCivilDate(today);
  const offset = (shown.year - current.year) * 12 + shown.month - current.month;
  const listed = offset === 0 ? charges.filter((charge) => !charge.paid) : charges;
  const total = listed.reduce((sum, charge) => sum + charge.amountCents, 0);
  const monthName = date(monthBounds(shown).from, { month: "long" });
  const figureLabel =
    offset === 0
      ? t("subscriptions.calendar.remaining")
      : t(offset > 0 ? "subscriptions.calendar.due" : "subscriptions.calendar.charged", {
          month: monthName,
        });

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <p className="flex flex-col items-center gap-1 pt-2 text-center" aria-live="polite">
        <motion.span
          key={total}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
          className="font-semibold text-4xl tabular-nums [overflow-wrap:anywhere]"
        >
          {money(total)}
        </motion.span>
        <span className="text-muted-foreground text-sm">{figureLabel}</span>
      </p>
      <SubscriptionCalendar
        month={shown}
        today={today}
        charges={charges}
        subscriptions={subscriptions}
        onPrevious={() => setRequested((value) => shiftMonth(value, -1))}
        onNext={() => setRequested((value) => shiftMonth(value, 1))}
      />
      <UpcomingCharges
        title={t(offset < 0 ? "subscriptions.upcoming.past" : "subscriptions.upcoming.title")}
        today={today}
        charges={listed}
        subscriptions={subscriptions}
        onSelect={onSelect}
      />
    </div>
  );
}
