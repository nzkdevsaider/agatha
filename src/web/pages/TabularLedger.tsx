import { FilterBar } from "@/components/molecules/FilterBar";
import { CellDetail, PrimaryCell } from "@/components/molecules/PrimaryCell";
import { RowActions } from "@/components/molecules/RowActions";
import { DataTable, type DataTableFeatures } from "@/components/organisms/data-table";
import { ScreenTemplate } from "@/components/templates/ScreenTemplate";
import { Button } from "@/components/ui/button";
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
import { useCatalogRefresh, useRefreshCount } from "@/lib/catalog-events";
import { cn } from "@/lib/utils";
import type { ColumnDef } from "@tanstack/react-table";
import { FileUp, Plus } from "lucide-react";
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
  const wantedRows = useRef(0);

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

  const refreshCount = useRefreshCount();

  useEffect(() => {
    void refreshCount;
    void Promise.all([api.getObligationTypes(), api.getCards(), api.getSubscriptions()])
      .then(([types, cardList, subscriptionList]) => {
        setObligationTypes(types.items);
        setCards(cardList.items);
        setSubscriptions(subscriptionList.items);
      })
      .catch((err) =>
        setRowsError(err instanceof Error ? err.message : t("records.requestFailed")),
      );
  }, [t, refreshCount]);

  useEffect(() => {
    const handle = window.setTimeout(() => setSearchQuery(searchInput.trim()), 250);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  const showCardFilter = filterObligationType === CARDS_TYPE_ID;
  const showSubscriptionFilter = filterObligationType === SUBSCRIPTIONS_TYPE_ID;
  const cardFilter = showCardFilter ? filterCard : null;
  const subscriptionFilter = showSubscriptionFilter ? filterSubscription : null;

  const fetchRows = useCallback(
    async (offset: number, keep = 0) => {
      latestRowsRequest.current += 1;
      const requestId = latestRowsRequest.current;
      wantedRows.current = Math.max(keep, offset + 1);
      setLoadingRows(true);
      setRowsError(null);
      const filters = {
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
      };
      try {
        const items: TransactionRowView[] = [];
        let matching = 0;
        do {
          const page = await api.getTransactions({ ...filters, offset: offset + items.length });
          if (requestId !== latestRowsRequest.current) return;
          items.push(...page.items);
          matching = page.total;
          if (page.items.length === 0) break;
        } while (offset + items.length < Math.min(keep, matching));
        setRows((previous) => (offset === 0 ? items : [...previous, ...items]));
        setTotal(matching);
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

  const reloadRows = useCallback(() => fetchRows(0, wantedRows.current), [fetchRows]);
  useCatalogRefresh(reloadRows);

  async function refreshAfterMutation(message: string) {
    await Promise.all([reloadRows(), onMutated()]);
    toast.add({ title: message, type: "success" });
  }

  const columns = useMemo<ColumnDef<DataTableFeatures, TransactionRowView>[]>(() => {
    const cardNames = new Map(cards.map((card) => [card.id, card.label]));
    const subscriptionNames = new Map(subscriptions.map((item) => [item.id, item.name]));
    const accountName = (tx: TransactionRowView) =>
      secret(accountNames.get(tx.accountId)) ?? t("ledger.unknownAccount");
    return [
      {
        id: "description",
        header: t("ledger.col.description"),
        cell: ({ row }) => {
          const tx = row.original;
          const cardLabel = tx.cardId ? secret(cardNames.get(tx.cardId)) : undefined;
          const link =
            (tx.subscriptionId && secret(subscriptionNames.get(tx.subscriptionId))) ||
            (cardLabel !== accountName(tx) && cardLabel) ||
            null;
          return (
            <PrimaryCell title={secret(tx.description)}>
              {link && (
                <CellDetail>
                  <span>{link}</span>
                </CellDetail>
              )}
              <CellDetail className="md:hidden">
                <span>{date(tx.occurredOn)}</span>
                <span>{accountName(tx)}</span>
              </CellDetail>
              <CellDetail className="lg:hidden">
                <span>{tx.category}</span>
              </CellDetail>
            </PrimaryCell>
          );
        },
      },
      {
        id: "date",
        header: t("ledger.col.date"),
        meta: { className: "hidden md:table-cell" },
        cell: ({ row }) => <span className="tabular-nums">{date(row.original.occurredOn)}</span>,
      },
      {
        id: "account",
        header: t("ledger.col.account"),
        meta: { className: "hidden md:table-cell" },
        cell: ({ row }) => (
          <span className="whitespace-normal [overflow-wrap:anywhere]">
            {accountName(row.original)}
          </span>
        ),
      },
      {
        id: "category",
        header: t("ledger.col.category"),
        meta: { className: "hidden lg:table-cell" },
        cell: ({ row }) => row.original.category,
      },
      {
        id: "type",
        header: t("ledger.col.type"),
        meta: { className: "hidden xl:table-cell" },
        cell: ({ row }) => (
          <span className="text-muted-foreground">{t(`txType.${row.original.type}`)}</span>
        ),
      },
      {
        id: "amount",
        header: t("ledger.col.amount"),
        meta: { align: "end" },
        cell: ({ row }) => (
          <span
            className={cn(
              "font-medium",
              row.original.amountCents >= 0 ? "text-positive" : "text-danger",
            )}
          >
            {money(row.original.amountCents)}
          </span>
        ),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">{t("categories.col.actions")}</span>,
        cell: ({ row }) => (
          <RowActions
            label={t("categories.actionsForMovement", { description: row.original.description })}
            groups={[
              [
                {
                  label: t("categories.change"),
                  onSelect: () => setChangingCategory(row.original),
                },
              ],
            ]}
          />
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

  const activeFilters = [
    filterFrom,
    filterTo,
    filterAccount,
    filterBank,
    filterCategory,
    filterType,
    filterObligationType,
    cardFilter,
    subscriptionFilter,
  ].filter(Boolean).length;

  function clearFilters() {
    setFilterFrom("");
    setFilterTo("");
    setFilterAccount(null);
    setFilterBank(null);
    setFilterCategory(null);
    setFilterType(null);
    setFilterObligationType(null);
    setFilterCard(null);
    setFilterSubscription(null);
  }

  return (
    <>
      <ScreenTemplate
        title={t("nav.movements")}
        figure={loadingRows && rows.length === 0 ? undefined : String(total)}
        figureLabel={tc("ledger.matchesLabel", total)}
        error={rowsError}
        actions={
          <>
            <Button variant="outline" onClick={() => setShowOfxModal(true)}>
              <FileUp data-icon="inline-start" aria-hidden="true" />
              {t("ofx.openBtn")}
            </Button>
            <Button onClick={() => setRecording(true)}>
              <Plus data-icon="inline-start" aria-hidden="true" />
              {t("ledger.recordBtn")}
            </Button>
          </>
        }
      >
        <FilterBar
          search={{
            label: t("ledger.filterSearch"),
            placeholder: t("ledger.filterSearchPlaceholder"),
            value: searchInput,
            onChange: setSearchInput,
          }}
          activeCount={activeFilters}
          onClear={clearFilters}
        >
          <div className="grid grid-cols-2 gap-2">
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
          </div>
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
        </FilterBar>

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
      </ScreenTemplate>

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
          await reloadRows();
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
    </>
  );
}
