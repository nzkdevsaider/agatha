import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useI18n } from "@/i18n";
import type { SubscriptionView } from "@/lib/api";
import { useState } from "react";
import { type CivilDate, addDays } from "../../../../core/calendar";
import type { SubscriptionCharge } from "../../../../core/subscription-calendar";
import { ServiceIcon } from "./ServiceIcon";

type Sort = "date" | "amount";

export function UpcomingCharges({
  title,
  today,
  charges,
  subscriptions,
  onSelect,
}: {
  title: string;
  today: CivilDate;
  charges: SubscriptionCharge[];
  subscriptions: SubscriptionView[];
  onSelect: (subscription: SubscriptionView) => void;
}) {
  const { t, date, money, secret } = useI18n();
  const [sort, setSort] = useState<Sort>("date");
  const byId = new Map(subscriptions.map((item) => [item.id, item]));
  const sorts = [
    { value: "date" as const, label: t("subscriptions.sort.date") },
    { value: "amount" as const, label: t("subscriptions.sort.amount") },
  ];
  const sorted =
    sort === "date" ? charges : [...charges].sort((a, b) => b.amountCents - a.amountCents);

  const when = (day: CivilDate) => {
    const short = date(day, { day: "numeric", month: "short" });
    if (day === today) return `${t("subscriptions.today")}, ${short}`;
    if (day === addDays(today, 1)) return `${t("subscriptions.tomorrow")}, ${short}`;
    return date(day, { weekday: "long", day: "numeric", month: "short" });
  };

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-base">{title}</h3>
        <Select items={sorts} value={sort} onValueChange={(next) => next && setSort(next)}>
          <SelectTrigger aria-label={t("subscriptions.sort.label")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {sorts.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      {sorted.length === 0 ? (
        <p className="py-4 text-center text-muted-foreground text-sm">
          {t("subscriptions.upcoming.empty")}
        </p>
      ) : (
        <ul className="flex flex-col">
          {sorted.map((charge) => {
            const subscription = byId.get(charge.subscriptionId);
            if (!subscription) return null;
            return (
              <li key={`${charge.subscriptionId} ${charge.date}`}>
                <Button
                  variant="ghost"
                  className="h-auto w-full justify-start gap-3 px-2 py-2 text-left md:h-auto"
                  onClick={() => onSelect(subscription)}
                >
                  <ServiceIcon name={subscription.name} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium">{secret(subscription.name)}</span>
                    <span className="font-normal text-muted-foreground text-xs">
                      {when(charge.date)}
                    </span>
                  </span>
                  <span className="font-medium tabular-nums">{money(charge.amountCents)}</span>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
