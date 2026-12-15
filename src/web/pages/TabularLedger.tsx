import { FileUp } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { OfxImportModal } from "../components/OfxImportModal";
import { SpotlightCard } from "../components/ui/spotlight-card";
import { useI18n } from "../i18n";
import type { TranslationKey } from "../i18n/en";
import { type AuditEventView, type DashboardView, type TransactionRowView, api } from "../lib/api";
import { formatMoney } from "../lib/utils";

const TX_TYPE_KEY: Record<TransactionRowView["type"], TranslationKey> = {
  Income: "txType.Income",
  RealExpense: "txType.RealExpense",
  Transfer: "txType.Transfer",
  ReconciliationAdjustment: "txType.ReconciliationAdjustment",
};

export function TabularLedger({
  dashboard,
  onMutated,
}: {
  dashboard: DashboardView;
  onMutated: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [rows, setRows] = useState<TransactionRowView[]>([]);
  const [filterType, setFilterType] = useState<string>("");
  const [auditEvents, setAuditEvents] = useState<AuditEventView[]>([]);
  const [auditActor, setAuditActor] = useState<string>("");
  const [auditOutcome, setAuditOutcome] = useState<"" | "ok" | "error">("");
  const [txType, setTxType] = useState<"Income" | "RealExpense" | "Transfer">("RealExpense");
  const [accountId, setAccountId] = useState("acc-checking");
  const [counterpartyId, setCounterpartyId] = useState("acc-savings");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Discretionary");
  const [description, setDescription] = useState("");
  const [statementDebt, setStatementDebt] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [showOfxModal, setShowOfxModal] = useState(false);

  const loadRows = useCallback(async () => {
    const res = await api.getTransactions({ type: filterType || undefined });
    setRows(res.items);
  }, [filterType]);

  const loadAudit = useCallback(async () => {
    const res = await api.getAuditEvents({
      actor: auditActor || undefined,
      outcome: auditOutcome || undefined,
      limit: 30,
    });
    setAuditEvents(res.items);
  }, [auditActor, auditOutcome]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  async function handleAddTransaction(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const amountCents = Math.round(Number(amount) * 100);
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      setMessage(t("ledger.invalidAmount"));
      return;
    }
    await api.createTransaction({
      accountId,
      counterpartyAccountId: txType === "Transfer" ? counterpartyId : undefined,
      type: txType,
      amountCents,
      category,
      description,
      occurredOn: dashboard.today,
    });
    setAmount("");
    setDescription("");
    await Promise.all([loadRows(), loadAudit(), onMutated()]);
  }

  async function handleReconcile(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const actualCents = Math.round(Number(statementDebt) * 100);
    if (!Number.isFinite(actualCents) || actualCents < 0) {
      setMessage(t("ledger.invalidStatementDebt"));
      return;
    }
    await api.reconcileCreditCard({
      accountId: "acc-credit",
      statementClosingDate: dashboard.creditCard?.cycle.currentStatementClose ?? dashboard.today,
      actualStatementDebtCents: actualCents,
      notes: t("ledger.reconcileNote"),
    });
    setStatementDebt("");
    await Promise.all([loadRows(), loadAudit(), onMutated()]);
    setMessage(t("ledger.reconciledNotice"));
  }

  const accountNames = new Map(dashboard.accounts.map((a) => [a.id, a.name]));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SpotlightCard className="lg:col-span-2">
          <h2 className="text-sm font-semibold">{t("ledger.recordTitle")}</h2>
          <form
            onSubmit={handleAddTransaction}
            className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3"
          >
            <select
              aria-label={t("ledger.typeAria")}
              value={txType}
              onChange={(e) => setTxType(e.target.value as "Income" | "RealExpense" | "Transfer")}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
            >
              <option value="RealExpense">{t("txType.RealExpense")}</option>
              <option value="Income">{t("txType.Income")}</option>
              <option value="Transfer">{t("txType.Transfer")}</option>
            </select>

            <select
              aria-label={t("ledger.accountAria")}
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
            >
              {dashboard.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            {txType === "Transfer" && (
              <select
                aria-label={t("ledger.counterpartyAria")}
                value={counterpartyId}
                onChange={(e) => setCounterpartyId(e.target.value)}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
              >
                {dashboard.accounts
                  .filter((a) => a.id !== accountId)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {t("ledger.toAccount", { name: a.name })}
                    </option>
                  ))}
              </select>
            )}

            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder={t("ledger.amountPlaceholder")}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs tabular-nums"
            />
            <input
              type="text"
              required
              placeholder={t("ledger.categoryPlaceholder")}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              required
              placeholder={t("ledger.descriptionPlaceholder")}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="rounded-md bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              {t("ledger.commitBtn")}
            </button>
          </form>
        </SpotlightCard>

        <SpotlightCard>
          <h2 className="text-sm font-semibold">{t("ledger.reconcileTitle")}</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
            {t("ledger.projectedDebt", {
              amount: formatMoney(dashboard.creditCard?.debtCents ?? 0),
            })}
          </p>
          <form onSubmit={handleReconcile} className="mt-3 space-y-2">
            <input
              type="number"
              step="0.01"
              min="0"
              required
              placeholder={t("ledger.statementDebtPlaceholder")}
              value={statementDebt}
              onChange={(e) => setStatementDebt(e.target.value)}
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs tabular-nums"
            />
            <button
              type="submit"
              className="w-full rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
            >
              {t("ledger.reconcileBtn")}
            </button>
          </form>
        </SpotlightCard>
      </div>

      {message && (
        <p className="rounded-lg bg-sky-500/15 px-3 py-2 text-xs text-sky-200">{message}</p>
      )}

      <SpotlightCard>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">
            {t("ledger.tableTitle", { count: rows.length })}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowOfxModal(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-xs font-medium text-sky-300 hover:bg-sky-500/25"
            >
              <FileUp className="h-3.5 w-3.5" />
              {t("ofx.openBtn")}
            </button>
            <select
              aria-label={t("ledger.filterAria")}
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs"
            >
              <option value="">{t("ledger.filterAll")}</option>
              <option value="Income">{t("txType.Income")}</option>
              <option value="RealExpense">{t("txType.RealExpense")}</option>
              <option value="Transfer">{t("txType.Transfer")}</option>
              <option value="ReconciliationAdjustment">
                {t("txType.ReconciliationAdjustment")}
              </option>
            </select>
          </div>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <th className="px-2 py-2">{t("ledger.col.date")}</th>
                <th className="px-2 py-2">{t("ledger.col.cycle")}</th>
                <th className="px-2 py-2">{t("ledger.col.account")}</th>
                <th className="px-2 py-2">{t("ledger.col.type")}</th>
                <th className="px-2 py-2">{t("ledger.col.category")}</th>
                <th className="px-2 py-2">{t("ledger.col.description")}</th>
                <th className="px-2 py-2 text-right">{t("ledger.col.amount")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((tx) => (
                <tr key={tx.id} className="border-b border-[var(--border-subtle)]/40">
                  <td className="px-2 py-2">{tx.occurredOn}</td>
                  <td className="px-2 py-2 text-[var(--text-muted)]">{tx.payCycleId}</td>
                  <td className="px-2 py-2">{accountNames.get(tx.accountId) ?? tx.accountId}</td>
                  <td className="px-2 py-2">{t(TX_TYPE_KEY[tx.type])}</td>
                  <td className="px-2 py-2">{tx.category}</td>
                  <td className="px-2 py-2">{tx.description}</td>
                  <td
                    className={`px-2 py-2 text-right font-semibold ${
                      tx.amountCents >= 0 ? "text-emerald-400" : "text-rose-300"
                    }`}
                  >
                    {formatMoney(tx.amountCents)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SpotlightCard>

      <SpotlightCard>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">
              {t("audit.title", { count: auditEvents.length })}
            </h2>
            <p className="text-[11px] text-[var(--text-muted)]">{t("audit.subtitle")}</p>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label={t("audit.col.actor")}
              value={auditActor}
              onChange={(e) => setAuditActor(e.target.value)}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs"
            >
              <option value="">{t("audit.filterActorAll")}</option>
              <option value="user">{t("audit.filterActorUser")}</option>
              <option value="ai">{t("audit.filterActorAi")}</option>
              <option value="system">{t("audit.filterActorSystem")}</option>
            </select>
            <select
              aria-label={t("audit.col.outcome")}
              value={auditOutcome}
              onChange={(e) => setAuditOutcome(e.target.value as "" | "ok" | "error")}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs"
            >
              <option value="">{t("audit.filterOutcomeAll")}</option>
              <option value="ok">{t("audit.outcomeOk")}</option>
              <option value="error">{t("audit.outcomeError")}</option>
            </select>
          </div>
        </div>

        <div className="mt-3 overflow-x-auto">
          {auditEvents.length === 0 ? (
            <p className="py-4 text-center text-xs text-[var(--text-muted)]">{t("audit.empty")}</p>
          ) : (
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="px-2 py-2">{t("audit.col.time")}</th>
                  <th className="px-2 py-2">{t("audit.col.actor")}</th>
                  <th className="px-2 py-2">{t("audit.col.action")}</th>
                  <th className="px-2 py-2">{t("audit.col.outcome")}</th>
                  <th className="px-2 py-2">{t("audit.col.details")}</th>
                </tr>
              </thead>
              <tbody>
                {auditEvents.map((ev) => (
                  <tr key={ev.id} className="border-b border-[var(--border-subtle)]/40">
                    <td className="px-2 py-2 text-[var(--text-muted)]">
                      {ev.createdAt.slice(0, 19).replace("T", " ")}
                    </td>
                    <td className="px-2 py-2 font-mono text-[11px]">{ev.actor}</td>
                    <td className="px-2 py-2 font-medium">{ev.action}</td>
                    <td className="px-2 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          ev.outcome === "error"
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-emerald-500/20 text-emerald-300"
                        }`}
                      >
                        {ev.outcome === "error" ? t("audit.outcomeError") : t("audit.outcomeOk")}
                      </span>
                    </td>
                    <td className="max-w-xs truncate px-2 py-2 text-[var(--text-muted)]">
                      {ev.errorMessage ?? ev.detailsJson ?? ev.entityId ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </SpotlightCard>

      {showOfxModal && (
        <OfxImportModal
          accounts={dashboard.accounts}
          onClose={() => setShowOfxModal(false)}
          onImported={async (notice) => {
            setMessage(notice);
            await Promise.all([loadRows(), loadAudit(), onMutated()]);
          }}
        />
      )}
    </div>
  );
}
