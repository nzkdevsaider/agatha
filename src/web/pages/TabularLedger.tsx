import { Card } from "@/components/legacy-card";
import { Dialog } from "@/components/legacy-dialog";
import { FileUp } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { OfxImportModal } from "../components/OfxImportModal";
import { useI18n } from "../i18n";
import type { TranslationKey } from "../i18n/en";
import { type AuditEventView, type DashboardView, type TransactionRowView, api } from "../lib/api";

const TX_TYPE_KEY: Record<TransactionRowView["type"], TranslationKey> = {
  Income: "txType.Income",
  RealExpense: "txType.RealExpense",
  Transfer: "txType.Transfer",
  ReconciliationAdjustment: "txType.ReconciliationAdjustment",
};

const RECORDABLE_TYPES = ["RealExpense", "Income", "Transfer"] as const;
type RecordableType = (typeof RECORDABLE_TYPES)[number];

const controlClass = "w-full min-w-0 rounded-lg border border-line bg-elevated px-3 py-2 text-sm";
const labelClass = "flex min-w-0 flex-col gap-1 text-sm text-muted-foreground";
const primaryButtonClass =
  "rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50";
const secondaryButtonClass =
  "rounded-lg border border-line px-3 py-2 text-sm hover:bg-elevated disabled:opacity-50";
const headCellClass = "px-3 py-2 font-medium";
const cellClass = "px-3 py-2";

const autofocusOnMount = (element: HTMLElement | null) => element?.setAttribute("autofocus", "");

function describeError(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

function ErrorAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
      {message}
    </p>
  );
}

export function TabularLedger({
  dashboard,
  onMutated,
}: {
  dashboard: DashboardView;
  onMutated: () => Promise<void>;
}) {
  const { t, tc, money, date, timestamp } = useI18n();
  const tableHeadingId = useId();
  const auditHeadingId = useId();

  const [rows, setRows] = useState<TransactionRowView[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingRows, setLoadingRows] = useState(false);
  const [rowsError, setRowsError] = useState<string | null>(null);
  const [filterType, setFilterType] = useState("");
  const [filterAccount, setFilterAccount] = useState("");
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const latestRowsRequest = useRef(0);

  const [auditEvents, setAuditEvents] = useState<AuditEventView[]>([]);
  const [auditActor, setAuditActor] = useState("");
  const [auditOutcome, setAuditOutcome] = useState<"" | "ok" | "error">("");
  const [auditError, setAuditError] = useState<string | null>(null);

  const [txType, setTxType] = useState<RecordableType>("RealExpense");
  const [accountId, setAccountId] = useState("");
  const [counterpartyId, setCounterpartyId] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Discretionary");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const [cardId, setCardId] = useState("");
  const [statementDebt, setStatementDebt] = useState("");
  const [reconcileDraftCents, setReconcileDraftCents] = useState<number | null>(null);
  const [reconciling, setReconciling] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showOfxModal, setShowOfxModal] = useState(false);

  const accountNames = new Map(dashboard.accounts.map((a) => [a.id, a.name]));
  const accountName = (id: string) => accountNames.get(id) ?? t("ledger.unknownAccount");

  const activeAccountId = accountId || dashboard.accounts[0]?.id || "";
  const counterpartyOptions = dashboard.accounts.filter((a) => a.id !== activeAccountId);
  const activeCounterpartyId = counterpartyOptions.some((a) => a.id === counterpartyId)
    ? counterpartyId
    : (counterpartyOptions[0]?.id ?? "");

  const creditCards = dashboard.creditCards;
  const activeCard = creditCards.find((c) => c.accountId === cardId) ?? creditCards[0] ?? null;

  useEffect(() => {
    const handle = window.setTimeout(() => setSearchQuery(searchInput.trim()), 250);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  const fetchRows = useCallback(
    async (offset: number) => {
      latestRowsRequest.current += 1;
      const requestId = latestRowsRequest.current;
      setLoadingRows(true);
      setRowsError(null);
      try {
        const res = await api.getTransactions({
          type: filterType,
          accountId: filterAccount,
          from: filterFrom,
          to: filterTo,
          q: searchQuery,
          offset,
        });
        if (requestId !== latestRowsRequest.current) return;
        setRows((previous) => (offset === 0 ? res.items : [...previous, ...res.items]));
        setTotal(res.total);
      } catch (err) {
        if (requestId !== latestRowsRequest.current) return;
        setRowsError(describeError(err, t("records.requestFailed")));
      } finally {
        if (requestId === latestRowsRequest.current) setLoadingRows(false);
      }
    },
    [filterType, filterAccount, filterFrom, filterTo, searchQuery, t],
  );

  const loadAudit = useCallback(async () => {
    setAuditError(null);
    try {
      const res = await api.getAuditEvents({
        actor: auditActor || undefined,
        outcome: auditOutcome || undefined,
        limit: 30,
      });
      setAuditEvents(res.items);
    } catch (err) {
      setAuditError(describeError(err, t("records.requestFailed")));
    }
  }, [auditActor, auditOutcome, t]);

  useEffect(() => {
    void fetchRows(0);
  }, [fetchRows]);

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  async function refreshAfterMutation() {
    await Promise.all([fetchRows(0), loadAudit(), onMutated()]);
  }

  async function handleAddTransaction(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setNotice(null);
    const amountCents = Math.round(Number(amount) * 100);
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      setFormError(t("ledger.invalidAmount"));
      return;
    }
    setSaving(true);
    try {
      await api.createTransaction({
        accountId: activeAccountId,
        counterpartyAccountId: txType === "Transfer" ? activeCounterpartyId : undefined,
        type: txType,
        amountCents,
        category,
        description,
        occurredOn: dashboard.today,
      });
      setAmount("");
      setDescription("");
      await refreshAfterMutation();
    } catch (err) {
      setFormError(describeError(err, t("records.requestFailed")));
    } finally {
      setSaving(false);
    }
  }

  function handleReconcileSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setNotice(null);
    const actualCents = Math.round(Number(statementDebt) * 100);
    if (!Number.isFinite(actualCents) || actualCents < 0) {
      setFormError(t("ledger.invalidStatementDebt"));
      return;
    }
    setReconcileDraftCents(actualCents);
  }

  async function confirmReconcile() {
    if (reconcileDraftCents === null || !activeCard) return;
    const actualCents = reconcileDraftCents;
    setReconcileDraftCents(null);
    setReconciling(true);
    try {
      await api.reconcileCreditCard({
        accountId: activeCard.accountId,
        statementClosingDate: activeCard.cycle.currentStatementClose,
        actualStatementDebtCents: actualCents,
        notes: t("ledger.reconcileNote"),
      });
      setStatementDebt("");
      await refreshAfterMutation();
      setNotice(t("ledger.reconciledNotice"));
    } catch (err) {
      setFormError(describeError(err, t("records.requestFailed")));
    } finally {
      setReconciling(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="text-base font-semibold">{t("ledger.recordTitle")}</h2>
          <form
            onSubmit={handleAddTransaction}
            className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
          >
            <label className={labelClass}>
              <span>{t("ledger.typeLabel")}</span>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as RecordableType)}
                className={controlClass}
              >
                {RECORDABLE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(TX_TYPE_KEY[type])}
                  </option>
                ))}
              </select>
            </label>

            <label className={labelClass}>
              <span>{t("ledger.accountLabel")}</span>
              <select
                value={activeAccountId}
                onChange={(e) => setAccountId(e.target.value)}
                className={controlClass}
              >
                {dashboard.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>

            {txType === "Transfer" && (
              <label className={labelClass}>
                <span>{t("ledger.counterpartyLabel")}</span>
                <select
                  value={activeCounterpartyId}
                  onChange={(e) => setCounterpartyId(e.target.value)}
                  className={controlClass}
                >
                  {counterpartyOptions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className={labelClass}>
              <span>{t("ledger.amountLabel")}</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={`${controlClass} tabular-nums`}
              />
            </label>
            <label className={labelClass}>
              <span>{t("ledger.categoryLabel")}</span>
              <input
                type="text"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={controlClass}
              />
            </label>
            <label className={labelClass}>
              <span>{t("ledger.descriptionLabel")}</span>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={controlClass}
              />
            </label>
            <div className="sm:col-span-2 lg:col-span-3">
              <button type="submit" disabled={saving} className={primaryButtonClass}>
                {saving ? t("ledger.saving") : t("ledger.commitBtn")}
              </button>
            </div>
          </form>
        </Card>

        <Card>
          <h2 className="text-base font-semibold">{t("ledger.reconcileTitle")}</h2>
          {activeCard ? (
            <>
              <p className="mt-1 text-sm text-muted-foreground tabular-nums">
                {t("ledger.projectedDebt", { amount: money(activeCard.debtCents) })}
              </p>
              <form onSubmit={handleReconcileSubmit} className="mt-4 space-y-3">
                {creditCards.length > 1 && (
                  <label className={labelClass}>
                    <span>{t("ledger.cardLabel")}</span>
                    <select
                      value={activeCard.accountId}
                      onChange={(e) => setCardId(e.target.value)}
                      className={controlClass}
                    >
                      {creditCards.map((card) => (
                        <option key={card.accountId} value={card.accountId}>
                          {card.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className={labelClass}>
                  <span>{t("ledger.statementDebtLabel")}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    required
                    value={statementDebt}
                    onChange={(e) => setStatementDebt(e.target.value)}
                    className={`${controlClass} tabular-nums`}
                  />
                </label>
                <button type="submit" disabled={reconciling} className={secondaryButtonClass}>
                  {reconciling ? t("ledger.reconciling") : t("ledger.reconcileBtn")}
                </button>
              </form>
            </>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">{t("ledger.noCreditCard")}</p>
          )}
        </Card>
      </div>

      <ErrorAlert message={formError} />
      {notice && (
        <output className="block rounded-lg bg-positive/10 px-3 py-2 text-sm text-positive">
          {notice}
        </output>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={tableHeadingId} className="text-base font-semibold">
            {t("ledger.tableTitle")}
          </h2>
          <button
            type="button"
            onClick={() => setShowOfxModal(true)}
            className={`${secondaryButtonClass} inline-flex items-center gap-2`}
          >
            <FileUp className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t("ofx.openBtn")}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className={labelClass}>
            <span>{t("ledger.filterFrom")}</span>
            <input
              type="date"
              value={filterFrom}
              max={filterTo || undefined}
              onChange={(e) => setFilterFrom(e.target.value)}
              className={`${controlClass} tabular-nums`}
            />
          </label>
          <label className={labelClass}>
            <span>{t("ledger.filterTo")}</span>
            <input
              type="date"
              value={filterTo}
              min={filterFrom || undefined}
              onChange={(e) => setFilterTo(e.target.value)}
              className={`${controlClass} tabular-nums`}
            />
          </label>
          <label className={labelClass}>
            <span>{t("ledger.filterSearch")}</span>
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className={controlClass}
            />
          </label>
          <label className={labelClass}>
            <span>{t("ledger.filterAccount")}</span>
            <select
              value={filterAccount}
              onChange={(e) => setFilterAccount(e.target.value)}
              className={controlClass}
            >
              <option value="">{t("ledger.filterAllAccounts")}</option>
              {dashboard.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            <span>{t("ledger.filterType")}</span>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className={controlClass}
            >
              <option value="">{t("ledger.filterAll")}</option>
              {(Object.keys(TX_TYPE_KEY) as TransactionRowView["type"][]).map((type) => (
                <option key={type} value={type}>
                  {t(TX_TYPE_KEY[type])}
                </option>
              ))}
            </select>
          </label>
        </div>

        <output className="mt-3 block text-sm text-muted-foreground tabular-nums">
          {loadingRows && rows.length === 0 ? t("ledger.loading") : tc("ledger.matches", total)}
        </output>
        <ErrorAlert message={rowsError} />

        {rows.length === 0 && !loadingRows && !rowsError ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{t("ledger.empty")}</p>
        ) : (
          rows.length > 0 && (
            <section aria-labelledby={tableHeadingId} className="mt-3 relative overflow-x-auto">
              <table className="w-full text-left text-sm max-sm:block">
                <thead className="max-sm:hidden">
                  <tr className="border-b border-line text-muted-foreground">
                    <th scope="col" className={headCellClass}>
                      {t("ledger.col.date")}
                    </th>
                    <th scope="col" className={headCellClass}>
                      {t("ledger.col.account")}
                    </th>
                    <th scope="col" className={headCellClass}>
                      {t("ledger.col.type")}
                    </th>
                    <th scope="col" className={headCellClass}>
                      {t("ledger.col.category")}
                    </th>
                    <th scope="col" className={headCellClass}>
                      {t("ledger.col.description")}
                    </th>
                    <th scope="col" className={`${headCellClass} text-right`}>
                      {t("ledger.col.amount")}
                    </th>
                  </tr>
                </thead>
                <tbody className="max-sm:block">
                  {rows.map((tx) => (
                    <tr
                      key={tx.id}
                      className="border-b border-line/60 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:gap-y-0.5 max-sm:py-2.5"
                    >
                      <td
                        className={`${cellClass} whitespace-nowrap tabular-nums max-sm:order-4 max-sm:p-0 max-sm:text-right max-sm:text-xs max-sm:text-muted-foreground`}
                      >
                        {date(tx.occurredOn)}
                      </td>
                      <td
                        className={`${cellClass} max-w-48 truncate max-sm:order-3 max-sm:max-w-none max-sm:p-0 max-sm:text-xs max-sm:text-muted-foreground`}
                        title={accountName(tx.accountId)}
                      >
                        {accountName(tx.accountId)}
                      </td>
                      <td className={`${cellClass} whitespace-nowrap max-sm:hidden`}>
                        {t(TX_TYPE_KEY[tx.type])}
                      </td>
                      <td
                        className={`${cellClass} max-w-40 truncate max-sm:hidden`}
                        title={tx.category}
                      >
                        {tx.category}
                      </td>
                      <td
                        className={`${cellClass} max-w-64 truncate max-sm:order-1 max-sm:max-w-none max-sm:p-0`}
                        title={tx.description}
                      >
                        {tx.description}
                      </td>
                      <td
                        className={`${cellClass} whitespace-nowrap text-right font-medium tabular-nums max-sm:order-2 max-sm:p-0 ${
                          tx.amountCents >= 0 ? "text-positive" : "text-danger"
                        }`}
                      >
                        {money(tx.amountCents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )
        )}

        {rows.length > 0 && rows.length < total && (
          <div className="mt-3 flex justify-center">
            <button
              type="button"
              disabled={loadingRows}
              onClick={() => void fetchRows(rows.length)}
              className={secondaryButtonClass}
            >
              {loadingRows ? t("ledger.loading") : t("ledger.loadMore")}
            </button>
          </div>
        )}
      </Card>

      <Card>
        <h2 id={auditHeadingId} className="text-base font-semibold">
          {t("audit.title")}
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
          <label className={labelClass}>
            <span>{t("audit.col.actor")}</span>
            <select
              value={auditActor}
              onChange={(e) => setAuditActor(e.target.value)}
              className={controlClass}
            >
              <option value="">{t("audit.filterActorAll")}</option>
              <option value="user">{t("audit.filterActorUser")}</option>
              <option value="ai">{t("audit.filterActorAi")}</option>
              <option value="system">{t("audit.filterActorSystem")}</option>
            </select>
          </label>
          <label className={labelClass}>
            <span>{t("audit.col.outcome")}</span>
            <select
              value={auditOutcome}
              onChange={(e) => setAuditOutcome(e.target.value as "" | "ok" | "error")}
              className={controlClass}
            >
              <option value="">{t("audit.filterOutcomeAll")}</option>
              <option value="ok">{t("audit.outcomeOk")}</option>
              <option value="error">{t("audit.outcomeError")}</option>
            </select>
          </label>
        </div>
        <ErrorAlert message={auditError} />

        {auditEvents.length === 0 && !auditError ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{t("audit.empty")}</p>
        ) : (
          auditEvents.length > 0 && (
            <section aria-labelledby={auditHeadingId} className="mt-3 relative overflow-x-auto">
              <table className="w-full text-left text-sm max-sm:block">
                <thead className="max-sm:hidden">
                  <tr className="border-b border-line text-muted-foreground">
                    <th scope="col" className={headCellClass}>
                      {t("audit.col.time")}
                    </th>
                    <th scope="col" className={headCellClass}>
                      {t("audit.col.actor")}
                    </th>
                    <th scope="col" className={headCellClass}>
                      {t("audit.col.action")}
                    </th>
                    <th scope="col" className={headCellClass}>
                      {t("audit.col.outcome")}
                    </th>
                    <th scope="col" className={headCellClass}>
                      {t("audit.col.details")}
                    </th>
                  </tr>
                </thead>
                <tbody className="max-sm:block">
                  {auditEvents.map((ev) => {
                    const details = ev.errorMessage ?? ev.detailsJson ?? ev.entityId ?? "—";
                    return (
                      <tr
                        key={ev.id}
                        className="border-b border-line/60 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:gap-y-0.5 max-sm:py-2.5"
                      >
                        <td
                          className={`${cellClass} whitespace-nowrap text-muted-foreground tabular-nums max-sm:order-3 max-sm:p-0 max-sm:text-xs`}
                        >
                          {timestamp(ev.createdAt)}
                        </td>
                        <td
                          className={`${cellClass} whitespace-nowrap font-mono text-xs max-sm:order-4 max-sm:p-0 max-sm:text-right`}
                        >
                          {ev.actor}
                        </td>
                        <td
                          className={`${cellClass} font-medium break-words max-sm:order-1 max-sm:p-0`}
                        >
                          {ev.action}
                        </td>
                        <td className={`${cellClass} max-sm:order-2 max-sm:p-0`}>
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                              ev.outcome === "error"
                                ? "bg-danger/10 text-danger"
                                : "bg-positive/10 text-positive"
                            }`}
                          >
                            {ev.outcome === "error"
                              ? t("audit.outcomeError")
                              : t("audit.outcomeOk")}
                          </span>
                        </td>
                        <td
                          className={`${cellClass} max-w-xs truncate text-muted-foreground max-sm:order-5 max-sm:col-span-2 max-sm:max-w-none max-sm:p-0 max-sm:text-xs`}
                          title={details}
                        >
                          {details}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )
        )}
      </Card>

      <Dialog
        open={reconcileDraftCents !== null}
        onClose={() => setReconcileDraftCents(null)}
        title={t("ledger.reconcileDialogTitle")}
      >
        <div className="space-y-4 p-5">
          {activeCard && reconcileDraftCents !== null && (
            <p className="text-sm break-words">
              {t("ledger.reconcileBody", {
                card: activeCard.name,
                amount: money(reconcileDraftCents),
                date: date(activeCard.cycle.currentStatementClose),
              })}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              ref={autofocusOnMount}
              onClick={() => setReconcileDraftCents(null)}
              className={secondaryButtonClass}
            >
              {t("records.cancel")}
            </button>
            <button
              type="button"
              onClick={() => void confirmReconcile()}
              className={primaryButtonClass}
            >
              {t("ledger.reconcileConfirm")}
            </button>
          </div>
        </div>
      </Dialog>

      {showOfxModal && (
        <OfxImportModal
          accounts={dashboard.accounts}
          onClose={() => setShowOfxModal(false)}
          onImported={async (importNotice) => {
            setNotice(importNotice);
            await refreshAfterMutation();
          }}
        />
      )}
    </div>
  );
}
