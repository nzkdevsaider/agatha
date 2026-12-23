import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useI18n } from "@/i18n";
import type { ObligationView } from "@/lib/api";
import { cn } from "@/lib/utils";
import { motion } from "motion/react";
import { type KeyboardEvent, useState } from "react";
import { type CivilDate, addDays, parsePayCycleId } from "../../../core/calendar";
import { isObligationPaid } from "../../../core/cycles";

export type CycleObligation = Pick<
  ObligationView,
  "id" | "name" | "dueDate" | "expectedCents" | "transactionId" | "status"
>;

export interface CycleStatusProps {
  payCycleId: string;
  startDate: string;
  totalDays: number;
  remainingDays: number;
  obligations: CycleObligation[];
  movementCounts: Record<string, number> | null;
}

type DayState = "past" | "today" | "upcoming";

const ENTRANCE_EASE = [0.23, 1, 0.32, 1] as const;

function dayState(index: number, todayIndex: number): DayState {
  if (index < todayIndex) return "past";
  return index === todayIndex ? "today" : "upcoming";
}

export function CycleStatus({
  payCycleId,
  totalDays,
  startDate,
  remainingDays,
  obligations,
  movementCounts,
}: CycleStatusProps) {
  const { t, tc, date, money, secret } = useI18n();
  const { year, month, half } = parsePayCycleId(payCycleId);
  const monthLabel = date(`${year}-${String(month).padStart(2, "0")}-01`, {
    month: "long",
    year: "numeric",
  });
  const todayIndex = Math.min(Math.max(totalDays - remainingDays, 0), totalDays - 1);
  const daysLeft = tc("cycle.daysLeft", remainingDays);
  const stripLabel = `${t("cycle.statusLabel", { half, month: monthLabel, day: todayIndex + 1, total: totalDays })}. ${daysLeft}`;
  const [focusIndex, setFocusIndex] = useState(todayIndex);

  const days = Array.from({ length: totalDays }, (_, index) => {
    const civilDate = addDays(startDate as CivilDate, index);
    const state = dayState(index, todayIndex);
    const dueThatDay = obligations.filter((obligation) => obligation.dueDate === civilDate);
    const movements = state === "upcoming" ? undefined : movementCounts?.[civilDate];
    const dayName = date(civilDate, { weekday: "long", day: "numeric", month: "short" });
    const details = [
      ...(state === "today" ? [daysLeft] : []),
      ...(state !== "upcoming" && movementCounts
        ? [movements ? tc("cycle.movements", movements) : t("cycle.noMovements")]
        : []),
      ...dueThatDay.map((obligation) =>
        t(isObligationPaid(obligation) ? "cycle.obligationPaid" : "cycle.obligationDue", {
          name: secret(obligation.name) ?? "",
          amount: money(obligation.expectedCents),
        }),
      ),
    ];
    return {
      civilDate,
      state,
      title: state === "today" ? t("cycle.dayToday", { date: dayName }) : dayName,
      details,
      obligation:
        dueThatDay.length === 0
          ? undefined
          : dueThatDay.every((obligation) => isObligationPaid(obligation))
            ? ("paid" as const)
            : ("due" as const),
    };
  });

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    const targets: Record<string, number> = {
      ArrowRight: Math.min(focusIndex + 1, totalDays - 1),
      ArrowLeft: Math.max(focusIndex - 1, 0),
      Home: 0,
      End: totalDays - 1,
    };
    const next = targets[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setFocusIndex(next);
    event.currentTarget.querySelectorAll<HTMLAnchorElement>("a")[next]?.focus();
  }

  return (
    <div className="group/cycle flex min-w-0 items-center gap-2.5">
      <span className="shrink-0 font-semibold text-foreground tabular-nums">{half}</span>
      <span aria-hidden="true" className="flex h-4 items-end gap-px sm:hidden">
        {days.map((day) => (
          <span
            key={day.civilDate}
            className={cn(
              "w-0.5 rounded-full",
              day.state === "today" ? "h-4" : "h-2.5",
              tickColor(day.state, day.obligation),
            )}
          />
        ))}
      </span>
      <span className="whitespace-nowrap tabular-nums sm:hidden">
        {t("cycle.daysLeftShort", { count: remainingDays })}
      </span>
      <div
        role="toolbar"
        aria-label={stripLabel}
        onKeyDown={moveFocus}
        className="hidden h-7 items-center sm:flex"
      >
        {days.map((day, index) => (
          <Tooltip key={day.civilDate}>
            <TooltipTrigger
              render={(props) => (
                <a
                  {...props}
                  href={`#/movements?from=${day.civilDate}&to=${day.civilDate}`}
                  tabIndex={index === focusIndex ? 0 : -1}
                  onFocus={(event) => {
                    props.onFocus?.(event);
                    setFocusIndex(index);
                  }}
                  aria-label={[day.title, ...day.details].join(". ")}
                  className="group/day flex h-7 w-2 items-center justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              )}
            >
              <motion.span
                initial={{ scaleY: 0.3, opacity: 0 }}
                animate={{ scaleY: 1, opacity: 1 }}
                transition={{ delay: index * 0.015, duration: 0.24, ease: ENTRANCE_EASE }}
                className="flex"
              >
                <span
                  data-day={day.state}
                  data-obligation={day.obligation}
                  className={cn(
                    "w-[3px] rounded-full transition-transform duration-150 ease-out group-hover/day:scale-x-150 group-hover/day:scale-y-150 group-focus-visible/day:scale-x-150 group-focus-visible/day:scale-y-150",
                    day.state === "today" ? "h-4" : "h-2.5",
                    tickColor(day.state, day.obligation),
                  )}
                />
              </motion.span>
            </TooltipTrigger>
            <TooltipContent className="flex-col items-start gap-0.5">
              <span className="font-medium">{day.title}</span>
              {day.details.map((detail) => (
                <span key={detail}>{detail}</span>
              ))}
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
      <span className="hidden whitespace-nowrap opacity-0 transition-opacity duration-150 ease-out group-focus-within/cycle:opacity-100 group-hover/cycle:opacity-100 lg:inline">
        {monthLabel}
      </span>
    </div>
  );
}

function tickColor(state: DayState, obligation: "paid" | "due" | undefined) {
  if (obligation) return "bg-(--series-4)";
  if (state === "today") return "bg-chart-2";
  return state === "past" ? "bg-foreground/55" : "bg-muted-foreground/25";
}
