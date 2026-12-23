import {
  DataTable,
  type DataTableFeatures,
  SortableHeader,
} from "@/components/organisms/data-table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { useI18n } from "@/i18n";
import { type AccountView, type CardView, type SubscriptionView, api } from "@/lib/api";
import { useCatalogRefresh } from "@/lib/catalog-events";
import type { ColumnDef } from "@tanstack/react-table";
import { EllipsisVertical, Plus, Repeat } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  SubscriptionDialog,
  type SubscriptionDialogTarget,
} from "../../components/organisms/subscriptions/SubscriptionDialog";

const MONTHLY_FACTOR = { monthly: 1, semi_monthly: 2, annual: 1 / 12 } as const;

export function SubscriptionsPage({ onMutated }: { onMutated: () => Promise<void> }) {
  const { t, money, locale, secret } = useI18n();
  const [subscriptions, setSubscriptions] = useState<SubscriptionView[] | null>(null);
  const [cards, setCards] = useState<CardView[]>([]);
  const [accounts, setAccounts] = useState<AccountView[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialogTarget, setDialogTarget] = useState<SubscriptionDialogTarget | null>(null);
  const [deactivating, setDeactivating] = useState<SubscriptionView | null>(null);

  const load = useCallback(async () => {
    try {
      const [subscriptionList, cardList, accountList] = await Promise.all([
        api.getSubscriptions(),
        api.getCards(),
        api.getAccounts(),
      ]);
      setSubscriptions(subscriptionList.items);
      setCards(cardList.items);
      setAccounts(accountList.items);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t("subscriptions.loadFailed"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);
  useCatalogRefresh(load);

  async function refresh() {
    await Promise.all([load(), onMutated()]);
    toast.add({ title: t("subscriptions.saved"), type: "success" });
  }

  const setActive = useCallback(
    async (subscription: SubscriptionView, isActive: boolean) => {
      try {
        await api.updateSubscription(subscription.id, { isActive });
        await Promise.all([load(), onMutated()]);
        toast.add({ title: t("subscriptions.saved"), type: "success" });
      } catch (err) {
        toast.add({
          title: err instanceof Error ? err.message : t("subscriptions.saveFailed"),
          type: "error",
        });
      }
    },
    [load, onMutated, t],
  );

  const columns = useMemo<ColumnDef<DataTableFeatures, SubscriptionView>[]>(() => {
    const monthName = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
    const paysWith = (subscription: SubscriptionView) => {
      const card = cards.find((item) => item.id === subscription.cardId);
      if (card) return card.label;
      return accounts.find((item) => item.id === subscription.accountId)?.name ?? "";
    };
    const schedule = ({ cadence, dueDay, dueMonth, assignedCycle }: SubscriptionView) =>
      cadence === "annual" && dueMonth
        ? t("subscriptions.schedule.annual", {
            day: dueDay,
            month: monthName.format(Date.UTC(2000, dueMonth - 1, 1)),
          })
        : `${t(`subscriptions.schedule.${cadence === "annual" ? "monthly" : cadence}`, { day: dueDay })} · ${assignedCycle}`;
    return [
      {
        id: "name",
        accessorFn: (row) => row.name,
        header: ({ column }) => (
          <SortableHeader column={column} label={t("subscriptions.col.name")} />
        ),
        cell: ({ row }) => {
          const via = paysWith(row.original);
          return (
            <div className="flex min-w-0 max-w-96 flex-col gap-0.5 whitespace-normal">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span className="font-medium [overflow-wrap:anywhere]">
                  {secret(row.original.name)}
                </span>
                {!row.original.isActive && (
                  <Badge variant="outline">{t("subscriptions.inactive")}</Badge>
                )}
              </div>
              <span className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
                {schedule(row.original)} · {via}
              </span>
            </div>
          );
        },
      },
      {
        id: "amount",
        accessorFn: (row) => row.expectedCents,
        header: ({ column }) => (
          <SortableHeader column={column} label={t("subscriptions.col.amount")} align="end" />
        ),
        cell: ({ row }) => (
          <div className="text-right font-medium tabular-nums">
            {money(row.original.expectedCents)}
          </div>
        ),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">{t("subscriptions.col.actions")}</span>,
        cell: ({ row }) => {
          const subscription = row.original;
          return (
            <div className="flex justify-end">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("subscriptions.actionsFor", { name: subscription.name })}
                    />
                  }
                >
                  <EllipsisVertical aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => setDialogTarget(subscription)}>
                      {t("subscriptions.edit")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      render={(props) => (
                        <a
                          {...props}
                          href={`#/movements?subscriptionId=${encodeURIComponent(subscription.id)}`}
                        />
                      )}
                    >
                      {t("subscriptions.movements")}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuItem
                      variant={subscription.isActive ? "destructive" : "default"}
                      onClick={() =>
                        subscription.isActive
                          ? setDeactivating(subscription)
                          : void setActive(subscription, true)
                      }
                    >
                      {subscription.isActive
                        ? t("subscriptions.deactivate")
                        : t("subscriptions.reactivate")}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      },
    ];
  }, [accounts, cards, locale, money, secret, setActive, t]);

  const sorted = useMemo(
    () =>
      subscriptions
        ? [...subscriptions].sort((a, b) => Number(b.isActive) - Number(a.isActive))
        : [],
    [subscriptions],
  );
  const monthlyTotal = sorted
    .filter((item) => item.isActive)
    .reduce((sum, item) => sum + item.expectedCents * MONTHLY_FACTOR[item.cadence], 0);

  return (
    <section aria-labelledby="subscriptions-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="subscriptions-title" className="font-semibold text-base">
          {t("nav.subscriptions")}
        </h2>
        {sorted.length > 0 && (
          <Button onClick={() => setDialogTarget("create")}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("subscriptions.new")}
          </Button>
        )}
      </div>

      {loadError && (
        <Alert variant="destructive">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {subscriptions === null && !loadError && <Skeleton className="h-48 rounded-lg" />}

      {subscriptions !== null &&
        (sorted.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Repeat aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{t("subscriptions.emptyTitle")}</EmptyTitle>
              <EmptyDescription>{t("subscriptions.emptyBody")}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button onClick={() => setDialogTarget("create")}>
                <Plus data-icon="inline-start" aria-hidden="true" />
                {t("subscriptions.new")}
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <DataTable
            columns={columns}
            data={sorted}
            getRowId={(row) => row.id}
            empty={null}
            pageSize={20}
            footer={
              <span className="tabular-nums">
                {t("subscriptions.monthlyTotal", { amount: money(Math.round(monthlyTotal)) })}
              </span>
            }
          />
        ))}

      <SubscriptionDialog
        target={dialogTarget}
        cards={cards}
        accounts={accounts}
        onClose={() => setDialogTarget(null)}
        onSaved={async () => {
          setDialogTarget(null);
          await refresh();
        }}
      />

      <AlertDialog
        open={deactivating !== null}
        onOpenChange={(open) => !open && setDeactivating(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("subscriptions.deactivateTitle", { name: deactivating?.name ?? "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("subscriptions.deactivateBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("subscriptions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const subscription = deactivating;
                setDeactivating(null);
                if (subscription) void setActive(subscription, false);
              }}
            >
              {t("subscriptions.deactivate")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
