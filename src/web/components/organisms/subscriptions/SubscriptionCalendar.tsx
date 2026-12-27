import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useI18n } from "@/i18n";
import type { SubscriptionView } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import type { CivilDate } from "../../../../core/calendar";
import {
  type CalendarMonth,
  type SubscriptionCharge,
  calendarGrid,
} from "../../../../core/subscription-calendar";
import { PageRoll } from "./PageRoll";
import { ServiceIcon } from "./ServiceIcon";

const RINGS = Array.from({ length: 13 }, (_, index) => index);
const WEEKDAY_ANCHORS = calendarGrid(2026, 6).slice(0, 7);

export function SubscriptionCalendar({
  month,
  today,
  charges,
  subscriptions,
  onPrevious,
  onNext,
}: {
  month: CalendarMonth;
  today: CivilDate;
  charges: SubscriptionCharge[];
  subscriptions: SubscriptionView[];
  onPrevious: () => void;
  onNext: () => void;
}) {
  const { t, date, money, secret } = useI18n();
  const monthKey = `${month.year}-${String(month.month).padStart(2, "0")}`;
  const names = new Map(subscriptions.map((item) => [item.id, item.name]));

  const describe = (charge: SubscriptionCharge) =>
    [
      secret(names.get(charge.subscriptionId) ?? ""),
      money(charge.amountCents),
      t(charge.paid ? "subscriptions.calendar.paid" : "subscriptions.calendar.pending"),
    ].join(", ");

  const page = (
    <div className="px-3 pt-3 pb-2">
      <h3 className="flex h-11 items-center px-2 text-base md:h-10">
        <span className="font-semibold first-letter:uppercase">
          {date(`${monthKey}-01`, { month: "long" })}
        </span>
        <span className="ml-1.5 text-muted-foreground">{month.year}</span>
      </h3>
      <div
        aria-hidden="true"
        className="grid grid-cols-7 text-center text-muted-foreground text-xs"
      >
        {WEEKDAY_ANCHORS.map((day) => (
          <span key={day} className="py-1 first-letter:uppercase">
            {date(day, { weekday: "short" })}
          </span>
        ))}
      </div>
      <ol className="grid h-60 auto-rows-fr grid-cols-7">
        {calendarGrid(month.year, month.month).map((day) => {
          const inMonth = day.startsWith(monthKey);
          const due = inMonth ? charges.filter((charge) => charge.date === day) : [];
          const [first] = due;
          const number = Number(day.slice(8));
          const label = [
            date(day, { day: "numeric", month: "long" }),
            ...due.map((charge) => describe(charge)),
          ].join(". ");
          return (
            <li key={day} className="flex items-center justify-center text-sm tabular-nums">
              {first ? (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-label={label}
                        aria-current={day === today ? "date" : undefined}
                        className={cn(
                          "relative flex size-10 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          day === today && "ring-2 ring-foreground",
                        )}
                      />
                    }
                  >
                    <ServiceIcon
                      name={names.get(first.subscriptionId) ?? ""}
                      className="size-7 shadow-sm"
                    />
                    <span className="absolute right-0 bottom-0 flex items-center rounded-full bg-card px-0.5 font-medium text-[10px] leading-3">
                      {due.every((charge) => charge.paid) && (
                        <Check aria-hidden="true" className="size-2.5 text-positive" />
                      )}
                      {number}
                    </span>
                    {due.length > 1 && (
                      <span className="absolute top-0 right-0 rounded-full bg-foreground px-1 font-medium text-[10px] text-background leading-3.5">
                        +{due.length - 1}
                      </span>
                    )}
                  </TooltipTrigger>
                  <TooltipContent>
                    <ul>
                      {due.map((charge) => (
                        <li key={charge.subscriptionId}>{describe(charge)}</li>
                      ))}
                    </ul>
                  </TooltipContent>
                </Tooltip>
              ) : (
                <span
                  aria-current={day === today ? "date" : undefined}
                  className={cn(
                    "flex size-8 items-center justify-center rounded-full",
                    !inMonth && "text-muted-foreground/50",
                    day === today && "bg-foreground font-semibold text-background",
                  )}
                >
                  {number}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );

  return (
    <div className="relative pt-2">
      <div aria-hidden="true" className="absolute inset-x-6 top-0 z-30 flex justify-between">
        {RINGS.map((ring) => (
          <span
            key={ring}
            className="h-4 w-1.5 rounded-full bg-gradient-to-r from-muted-foreground/30 via-muted to-muted-foreground/50"
          />
        ))}
      </div>
      <div className="relative rounded-2xl border border-border border-b-4 bg-card shadow-lg">
        <PageRoll pageKey={monthKey}>{page}</PageRoll>
        <div className="absolute top-3 right-3 z-10 flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("subscriptions.calendar.previous")}
            onClick={onPrevious}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("subscriptions.calendar.next")}
            onClick={onNext}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
