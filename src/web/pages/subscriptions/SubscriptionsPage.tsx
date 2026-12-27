import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { CellDetail, PrimaryCell } from "@/components/molecules/PrimaryCell";
import { RowActions } from "@/components/molecules/RowActions";
import {
  DataTable,
  type DataTableFeatures,
  SortableHeader,
} from "@/components/organisms/data-table";
import { ScreenTemplate } from "@/components/templates/ScreenTemplate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { useResource } from "@/hooks/use-resource";
import { useI18n } from "@/i18n";
import { type AccountView, type CardView, type SubscriptionView, api } from "@/lib/api";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Repeat } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { CalendarView } from "../../components/organisms/subscriptions/CalendarView";
import {
  SubscriptionDialog,
  type SubscriptionDialogTarget,
} from "../../components/organisms/subscriptions/SubscriptionDialog";

const MONTHLY_FACTOR = { monthly: 1, semi_monthly: 2, annual: 1 / 12 } as const;

async function fetchSubscriptions() {
  const [subscriptions, cards, accounts] = await Promise.all([
    api.getSubscriptions(),
    api.getCards(),
    api.getAccounts(),
  ]);
  return { subscriptions: subscriptions.items, cards: cards.items, accounts: accounts.items };
}

export function SubscriptionsPage({ onMutated }: { onMutated: () => Promise<void> }) {
  const { t, money, locale, secret } = useI18n();
  const { data, error, reload } = useResource(fetchSubscriptions, t("subscriptions.loadFailed"));
  const subscriptions = data?.subscriptions ?? null;
  const cards = useMemo(() => data?.cards ?? [], [data]);
  const accounts = useMemo(() => data?.accounts ?? [], [data]);
  const [dialogTarget, setDialogTarget] = useState<SubscriptionDialogTarget | null>(null);
  const [deactivating, setDeactivating] = useState<SubscriptionView | null>(null);
  const [tab, setTab] = useState("calendar");

  async function refresh() {
    await Promise.all([reload(), onMutated()]);
    toast.add({ title: t("subscriptions.saved"), type: "success" });
  }

  const setActive = useCallback(
    async (subscription: SubscriptionView, isActive: boolean) => {
      try {
        await api.updateSubscription(subscription.id, { isActive });
        await Promise.all([reload(), onMutated()]);
        toast.add({ title: t("subscriptions.saved"), type: "success" });
      } catch (err) {
        toast.add({
          title: err instanceof Error ? err.message : t("subscriptions.saveFailed"),
          type: "error",
        });
      }
    },
    [reload, onMutated, t],
  );

  const columns = useMemo<ColumnDef<DataTableFeatures, SubscriptionView>[]>(() => {
    const monthName = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
    const paysWith = (subscription: SubscriptionView) => {
      const card = cards.find((item) => item.id === subscription.cardId);
      if (card) return card.label;
      return accounts.find((item) => item.id === subscription.accountId)?.name ?? "";
    };
    const schedule = ({ cadence, dueDay, dueMonth }: SubscriptionView) =>
      cadence === "annual" && dueMonth
        ? t("subscriptions.schedule.annual", {
            day: dueDay,
            month: monthName.format(Date.UTC(2000, dueMonth - 1, 1)),
          })
        : t(`subscriptions.schedule.${cadence === "annual" ? "monthly" : cadence}`, {
            day: dueDay,
          });
    return [
      {
        id: "name",
        accessorFn: (row) => row.name,
        header: ({ column }) => (
          <SortableHeader column={column} label={t("subscriptions.col.name")} />
        ),
        cell: ({ row }) => (
          <PrimaryCell
            title={secret(row.original.name)}
            badges={
              !row.original.isActive && (
                <Badge variant="outline">{t("subscriptions.inactive")}</Badge>
              )
            }
          >
            <CellDetail className="sm:hidden">
              <span>{schedule(row.original)}</span>
              <span>{paysWith(row.original)}</span>
            </CellDetail>
          </PrimaryCell>
        ),
      },
      {
        id: "schedule",
        header: t("subscriptions.col.schedule"),
        meta: { className: "hidden sm:table-cell" },
        cell: ({ row }) => (
          <div className="flex flex-col whitespace-normal tabular-nums">
            <span>{schedule(row.original)}</span>
            <span className="text-muted-foreground text-xs">{row.original.assignedCycle}</span>
          </div>
        ),
      },
      {
        id: "paysWith",
        accessorFn: (row) => paysWith(row),
        header: ({ column }) => (
          <SortableHeader column={column} label={t("subscriptions.col.paysWith")} />
        ),
        meta: { className: "hidden sm:table-cell" },
        cell: ({ row }) => (
          <span className="whitespace-normal [overflow-wrap:anywhere]">
            {paysWith(row.original)}
          </span>
        ),
      },
      {
        id: "amount",
        accessorFn: (row) => row.expectedCents,
        header: ({ column }) => (
          <SortableHeader column={column} label={t("subscriptions.col.amount")} align="end" />
        ),
        meta: { align: "end" },
        cell: ({ row }) => <span className="font-medium">{money(row.original.expectedCents)}</span>,
      },
      {
        id: "actions",
        header: () => <span className="sr-only">{t("subscriptions.col.actions")}</span>,
        cell: ({ row }) => {
          const subscription = row.original;
          return (
            <RowActions
              label={t("subscriptions.actionsFor", { name: subscription.name })}
              groups={[
                [
                  { label: t("subscriptions.edit"), onSelect: () => setDialogTarget(subscription) },
                  {
                    label: t("subscriptions.movements"),
                    href: `#/movements?subscriptionId=${encodeURIComponent(subscription.id)}`,
                  },
                ],
                [
                  subscription.isActive
                    ? {
                        label: t("subscriptions.deactivate"),
                        destructive: true,
                        onSelect: () => setDeactivating(subscription),
                      }
                    : {
                        label: t("subscriptions.reactivate"),
                        onSelect: () => void setActive(subscription, true),
                      },
                ],
              ]}
            />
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

  const newButton = (
    <Button onClick={() => setDialogTarget("create")}>
      <Plus data-icon="inline-start" aria-hidden="true" />
      {t("subscriptions.new")}
    </Button>
  );

  return (
    <>
      <ScreenTemplate
        title={t("nav.subscriptions")}
        figure={tab === "all" ? money(Math.round(monthlyTotal)) : undefined}
        figureLabel={t("subscriptions.monthlyCost")}
        actions={newButton}
        error={error}
        loading={subscriptions === null}
        empty={
          subscriptions?.length === 0
            ? {
                icon: Repeat,
                title: t("subscriptions.emptyTitle"),
                description: t("subscriptions.emptyBody"),
                action: newButton,
              }
            : null
        }
      >
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="calendar">{t("subscriptions.tab.calendar")}</TabsTrigger>
            <TabsTrigger value="all">{t("subscriptions.tab.all")}</TabsTrigger>
          </TabsList>
          <TabsContent value="calendar">
            <CalendarView subscriptions={sorted} onSelect={setDialogTarget} />
          </TabsContent>
          <TabsContent value="all">
            <DataTable
              columns={columns}
              data={sorted}
              getRowId={(row) => row.id}
              empty={null}
              pageSize={20}
            />
          </TabsContent>
        </Tabs>
      </ScreenTemplate>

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

      <ConfirmDialog
        open={deactivating !== null}
        title={t("subscriptions.deactivateTitle", { name: deactivating?.name ?? "" })}
        description={t("subscriptions.deactivateBody")}
        confirmLabel={t("subscriptions.deactivate")}
        onConfirm={() => {
          const subscription = deactivating;
          setDeactivating(null);
          if (subscription) void setActive(subscription, false);
        }}
        onClose={() => setDeactivating(null)}
      />
    </>
  );
}
