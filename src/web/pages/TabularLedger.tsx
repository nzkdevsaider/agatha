import { DataTable, type DataTableFeatures } from "@/components/organisms/data-table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { useCategories } from "@/hooks/use-categories";
import { useI18n } from "@/i18n";
import {
  type CardView,
  type DashboardView,
  type ObligationTypeView,
  type SubscriptionView,
  type TransactionRowView,
  api,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import type { ColumnDef } from "@tanstack/react-table";
import { EllipsisVertical, FileUp, Plus } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { BankFilter } from "../components/molecules/BankFilter";
import { FilterSelect } from "../components/molecules/FilterSelect";
import { OfxImportModal } from "../components/organisms/OfxImportModal";
import { ChangeCategoryDialog } from "../components/organisms/ledger/ChangeCategoryDialog";
import { RecordDialog } from "../components/organisms/ledger/RecordDialog";
import { localizeTypeName } from "../components/organisms/obligations/form";

const TX_TYPES: TransactionRowView["type"][] = [
  "Income",
  "RealExpense",
  "Transfer",
  "ReconciliationAdjustment",
];

const CARDS_TYPE_ID = "type-cards";
const SUBSCRIPTIONS_TYPE_ID = "type-subscriptions";

function initialLinkFilters() {
  const params = new URLSearchParams(window.location.hash.split("?")[1] ?? "");
  const cardId = params.get("cardId");
  const subscriptionId = params.get("subscriptionId");
  return {
    accountId: params.get("accountId"),
    category: params.get("category"),
    bank: params.get("bank"),
    from: params.get("from"),
    to: params.get("to"),
    obligationTypeId: cardId ? CARDS_TYPE_ID : subscriptionId ? SUBSCRIPTIONS_TYPE_ID : null,
    cardId,
    subscriptionId,
  };
}

export function TabularLedger({
  dashboard,
  onMutated,
}: {
  dashboard: DashboardView;
  onMutated: () => Promise<void>;
}) {
  const { t, tc, money, date, secret } = useI18n();
  const id = useId();
  const [linkFilters] = useState(initialLinkFilters);

  const [rows, setRows] = useState<TransactionRowView[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingRows, setLoadingRows] = useState(false);
  const [rowsError, setRowsError] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<TransactionRowView["type"] | null>(null);
  const [filterAccount, setFilterAccount] = useState<string | null>(linkFilters.accountId);
  const [filterCategory, setFilterCategory] = useState<string | null>(linkFilters.category);
  const [filterBank, setFilterBank] = useState<string | null>(linkFilters.bank);
  const [filterFrom, setFilterFrom] = useState(linkFilters.from ?? "");
  const [filterTo, setFilterTo] = useState(linkFilters.to ?? "");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterObligationType, setFilterObligationType] = useState<string | null>(
    linkFilters.obligationTypeId,
  );
  const [filterCard, setFilterCard] = useState<string | null>(linkFilters.cardId);
  const [filterSubscription, setFilterSubscription] = useState<string | null>(
    linkFilters.subscriptionId,
  );
  const latestRowsRequest = useRef(0);

  const [obligationTypes, setObligationTypes] = useState<ObligationTypeView[]>([]);
  const [cards, setCards] = useState<CardView[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionView[]>([]);
  const [recording, setRecording] = useState(false);
  const [changingCategory, setChangingCategory] = useState<TransactionRowView | null>(null);
  const categoryList = useCategories();
  const [showOfxModal, setShowOfxModal] = useState(false);

  const accountNames = useMemo(
    () => new Map(dashboard.accounts.map((account) => [account.id, account.name])),
    [dashboard.accounts],
  );

  useEffect(() => {
    void Promise.all([api.getObligationTypes(), api.getCards(), api.getSubscriptions()])
      .then(([types, cardList, subscriptionList]) => {
        setObligationTypes(types.items);
        setCards(cardList.items);
        setSubscriptions(subscriptionList.items);
      })
      .catch((err) =>
        setRowsError(err instanceof Error ? err.message : t("records.requestFailed")),
      );
  }, [t]);

  useEffect(() => {
    const handle = window.setTimeout(() => setSearchQuery(searchInput.trim()), 250);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  const showCardFilter = filterObligationType === CARDS_TYPE_ID;
  const showSubscriptionFilter = filterObligationType === SUBSCRIPTIONS_TYPE_ID;
  const cardFilter = showCardFilter ? filterCard : null;
  const subscriptionFilter = showSubscriptionFilter ? filterSubscription : null;

  const fetchRows = useCallback(
    async (offset: number) => {
      latestRowsRequest.current += 1;
      const requestId = latestRowsRequest.current;
      setLoadingRows(true);
      setRowsError(null);
      try {
        const res = await api.getTransactions({
          type: filterType ?? undefined,
          accountId: filterAccount ?? undefined,
          category: filterCategory ?? undefined,
          bank: filterBank ?? undefined,
          from: filterFrom,
          to: filterTo,
          q: searchQuery,
          obligationTypeId:
            cardFilter || subscriptionFilter ? undefined : (filterObligationType ?? undefined),
          cardId: cardFilter ?? undefined,
          subscriptionId: subscriptionFilter ?? undefined,
          offset,
        });
        if (requestId !== latestRowsRequest.current) return;
        setRows((previous) => (offset === 0 ? res.items : [...previous, ...res.items]));
        setTotal(res.total);
      } catch (err) {
        if (requestId !== latestRowsRequest.current) return;
        setRowsError(err instanceof Error ? err.message : t("records.requestFailed"));
      } finally {
        if (requestId === latestRowsRequest.current) setLoadingRows(false);
      }
    },
    [
      filterType,
      filterAccount,
      filterCategory,
      filterBank,
      filterFrom,
      filterTo,
      searchQuery,
      filterObligationType,
      cardFilter,
      subscriptionFilter,
      t,
    ],
  );

  useEffect(() => {
    void fetchRows(0);
  }, [fetchRows]);

  const ledgerRevision = dashboard.ledgerRevision;
  const fetchedRevision = useRef(ledgerRevision);
  useEffect(() => {
    if (fetchedRevision.current === ledgerRevision) return;
    fetchedRevision.current = ledgerRevision;
    void fetchRows(0);
  }, [ledgerRevision, fetchRows]);

  async function refreshAfterMutation(message: string) {
    await Promise.all([fetchRows(0), onMutated()]);
    toast.add({ title: message, type: "success" });
  }

  const columns = useMemo<ColumnDef<DataTableFeatures, TransactionRowView>[]>(() => {
    const cardNames = new Map(cards.map((card) => [card.id, card.label]));
    const subscriptionNames = new Map(subscriptions.map((item) => [item.id, item.name]));
    return [
      {
        id: "description",
        header: t("ledger.col.description"),
        cell: ({ row }) => {
          const tx = row.original;
          const accountName = secret(accountNames.get(tx.accountId)) ?? t("ledger.unknownAccount");
          const cardLabel = tx.cardId ? secret(cardNames.get(tx.cardId)) : undefined;
          const link =
            (tx.subscriptionId && secret(subscriptionNames.get(tx.subscriptionId))) ||
            (cardLabel !== accountName && cardLabel) ||
            null;
          return (
            <div className="flex min-w-0 max-w-xl flex-col gap-0.5 whitespace-normal">
              <span className="font-medium [overflow-wrap:anywhere]">{secret(tx.description)}</span>
              <span className="text-muted-foreground text-xs tabular-nums [overflow-wrap:anywhere]">
                {[date(tx.occurredOn), accountName, tx.category, link].filter(Boolean).join(" · ")}
              </span>
            </div>
          );
        },
      },
      {
        id: "type",
        header: t("ledger.col.type"),
        meta: { className: "hidden md:table-cell" },
        cell: ({ row }) => (
          <span className="text-muted-foreground">{t(`txType.${row.original.type}`)}</span>
        ),
      },
      {
        id: "amount",
        header: () => <div className="text-right">{t("ledger.col.amount")}</div>,
        cell: ({ row }) => (
          <div
            className={cn(
              "text-right font-medium tabular-nums",
              row.original.amountCents >= 0 ? "text-positive" : "text-danger",
            )}
          >
            {money(row.original.amountCents)}
          </div>
        ),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">{t("categories.col.actions")}</span>,
        cell: ({ row }) => (
          <div className="flex justify-end">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("categories.actionsForMovement", {
                      description: row.original.description,
                    })}
                  />
                }
              >
                <EllipsisVertical aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                  <DropdownMenuItem onClick={() => setChangingCategory(row.original)}>
                    {t("categories.change")}
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
    ];
  }, [accountNames, cards, date, money, secret, subscriptions, t]);

  const typeItems = [
    { value: null, label: t("ledger.filterAll") },
    ...TX_TYPES.map((value) => ({ value, label: t(`txType.${value}`) })),
  ];
  const accountItems = [
    { value: null, label: t("ledger.filterAllAccounts") },
    ...dashboard.accounts.map((account) => ({ value: account.id, label: account.name })),
  ];
  const categoryItems = [
    { value: null, label: t("categories.filterAll") },
    ...categoryList.map((category) => ({ value: category.name, label: category.name })),
  ];
  const obligationTypeItems = [
    { value: null, label: t("ledger.filterAllObligations") },
    ...obligationTypes.map((type) => ({
      value: type.id,
      label: localizeTypeName(t, type.slug, type.name),
    })),
  ];
  const cardItems = [
    { value: null, label: t("ledger.filterAllCards") },
    ...cards.map((card) => ({
      value: card.id,
      label: card.label,
    })),
  ];
  const subscriptionItems = [
    { value: null, label: t("ledger.filterAllSubscriptions") },
    ...subscriptions.map((item) => ({ value: item.id, label: item.name })),
  ];

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t("ledger.tableTitle")}</h2>
          </CardTitle>
          <CardDescription className="tabular-nums" aria-live="polite">
            {loadingRows && rows.length === 0 ? t("ledger.loading") : tc("ledger.matches", total)}
          </CardDescription>
          <CardAction className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowOfxModal(true)}>
              <FileUp data-icon="inline-start" aria-hidden="true" />
              {t("ofx.openBtn")}
            </Button>
            <Button size="sm" onClick={() => setRecording(true)}>
              <Plus data-icon="inline-start" aria-hidden="true" />
              {t("ledger.recordBtn")}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field>
              <FieldLabel htmlFor={`${id}-search`}>{t("ledger.filterSearch")}</FieldLabel>
              <Input
                id={`${id}-search`}
                type="search"
                autoComplete="off"
                placeholder={t("ledger.filterSearchPlaceholder")}
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-from`}>{t("ledger.filterFrom")}</FieldLabel>
              <Input
                id={`${id}-from`}
                type="date"
                className="tabular-nums"
                value={filterFrom}
                max={filterTo || undefined}
                onChange={(event) => setFilterFrom(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-to`}>{t("ledger.filterTo")}</FieldLabel>
              <Input
                id={`${id}-to`}
                type="date"
                className="tabular-nums"
                value={filterTo}
                min={filterFrom || undefined}
                onChange={(event) => setFilterTo(event.target.value)}
              />
            </Field>
            <FilterSelect
              id={`${id}-account`}
              label={t("ledger.filterAccount")}
              value={filterAccount}
              onChange={setFilterAccount}
              items={accountItems}
            />
            <BankFilter id={`${id}-bank`} value={filterBank} onChange={setFilterBank} />
            <FilterSelect
              id={`${id}-category`}
              label={t("categories.filter")}
              value={filterCategory}
              onChange={setFilterCategory}
              items={categoryItems}
            />
            <FilterSelect
              id={`${id}-type`}
              label={t("ledger.filterType")}
              value={filterType}
              onChange={setFilterType}
              items={typeItems}
            />
            <FilterSelect
              id={`${id}-obligation`}
              label={t("ledger.filterObligation")}
              value={filterObligationType}
              onChange={setFilterObligationType}
              items={obligationTypeItems}
            />
            {showCardFilter && (
              <FilterSelect
                id={`${id}-card`}
                label={t("ledger.filterCard")}
                value={filterCard}
                onChange={setFilterCard}
                items={cardItems}
              />
            )}
            {showSubscriptionFilter && (
              <FilterSelect
                id={`${id}-subscription`}
                label={t("ledger.filterSubscription")}
                value={filterSubscription}
                onChange={setFilterSubscription}
                items={subscriptionItems}
              />
            )}
          </div>

          {rowsError && (
            <Alert variant="destructive">
              <AlertDescription>{rowsError}</AlertDescription>
            </Alert>
          )}

          <DataTable
            columns={columns}
            data={rows}
            getRowId={(row) => row.id}
            empty={
              <p className="px-3 py-6 text-center text-muted-foreground text-sm">
                {loadingRows ? t("ledger.loading") : t("ledger.empty")}
              </p>
            }
          />

          {rows.length > 0 && rows.length < total && (
            <div className="flex justify-center">
              <Button
                variant="outline"
                disabled={loadingRows}
                onClick={() => void fetchRows(rows.length)}
              >
                {loadingRows ? t("ledger.loading") : t("ledger.loadMore")}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <RecordDialog
        open={recording}
        accounts={dashboard.accounts}
        today={dashboard.today}
        onClose={() => setRecording(false)}
        onRecorded={async () => {
          setRecording(false);
          await refreshAfterMutation(t("ledger.recorded"));
        }}
      />

      <ChangeCategoryDialog
        transaction={changingCategory}
        onClose={() => setChangingCategory(null)}
        onSaved={async () => {
          setChangingCategory(null);
          await fetchRows(0);
          toast.add({ title: t("categories.changed"), type: "success" });
        }}
      />

      {showOfxModal && (
        <OfxImportModal
          accounts={dashboard.accounts}
          onClose={() => setShowOfxModal(false)}
          onImported={async (importNotice) => {
            await refreshAfterMutation(importNotice);
          }}
        />
      )}
    </div>
  );
}
