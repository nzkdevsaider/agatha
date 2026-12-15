import { CreditCard, Plus, Repeat } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { SpotlightCard } from "../components/ui/spotlight-card";
import { useI18n } from "../i18n";
import type { TranslationKey } from "../i18n/en";
import { type AccountView, type TemplateView, api } from "../lib/api";
import { formatMoney } from "../lib/utils";

const ACC_TYPE_KEY: Record<AccountView["type"], TranslationKey> = {
  Checking: "manage.accountType.Checking",
  Savings: "manage.accountType.Savings",
  CreditCard: "manage.accountType.CreditCard",
};

const CADENCE_KEY: Record<TemplateView["cadence"], TranslationKey> = {
  semi_monthly: "manage.cadence.semi_monthly",
  monthly: "manage.cadence.monthly",
  annual: "manage.cadence.annual",
};

export function ManageSetup({ onMutated }: { onMutated: () => Promise<void> }) {
  const { t } = useI18n();
  const [accounts, setAccounts] = useState<AccountView[]>([]);
  const [templates, setTemplates] = useState<TemplateView[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // New Account form
  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState<"Checking" | "Savings" | "CreditCard">("CreditCard");
  const [accBank, setAccBank] = useState("");
  const [accProvider, setAccProvider] = useState("VISA");
  const [accLast4, setAccLast4] = useState("");
  const [accOpening, setAccOpening] = useState("0");
  const [accDueDay, setAccDueDay] = useState("15");
  const [accClosingDay, setAccClosingDay] = useState("17");
  const [accInterestPct, setAccInterestPct] = useState("2");

  // New Template form
  const [tplName, setTplName] = useState("");
  const [tplType, setTplType] = useState<"RealExpense" | "Transfer">("RealExpense");
  const [tplCategory, setTplCategory] = useState("Utilities");
  const [tplAmount, setTplAmount] = useState("");
  const [tplCycle, setTplCycle] = useState<"Q15" | "Q30">("Q15");
  const [tplDueDay, setTplDueDay] = useState("15");
  const [tplCadence, setTplCadence] = useState<"semi_monthly" | "monthly" | "annual">("monthly");
  const [tplDueMonth, setTplDueMonth] = useState("10");
  const [tplCounterparty, setTplCounterparty] = useState("acc-savings");

  // Inline template amount edits
  const [tplEdits, setTplEdits] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    const [accRes, tplRes] = await Promise.all([api.getAccounts(), api.getTemplates()]);
    setAccounts(accRes.items);
    setTemplates(tplRes.items);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const openingNum = Number(accOpening);
      const openingBalanceCents = Math.round(
        (accType === "CreditCard" ? -Math.abs(openingNum) : openingNum) * 100,
      );
      await api.createAccount({
        name: accName.trim(),
        type: accType,
        openingBalanceCents,
        bank: accBank.trim() || null,
        provider: accType === "Savings" ? null : accProvider.trim() || null,
        last4: accLast4.trim().length === 4 ? accLast4.trim() : null,
        dueDay: accType === "CreditCard" ? Number(accDueDay) : null,
        closingDay: accType === "CreditCard" ? Number(accClosingDay) : null,
        monthlyInterestBps:
          accType === "CreditCard" ? Math.round(Number(accInterestPct) * 100) : null,
      });
      setAccName("");
      setAccBank("");
      setAccLast4("");
      setAccOpening("0");
      setNotice(t("manage.savedNotice"));
      await Promise.all([loadAll(), onMutated()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save account");
    }
  }

  async function handleCreateTemplate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const expectedCents = Math.round(Number(tplAmount) * 100);
      await api.createTemplate({
        name: tplName.trim(),
        type: tplType,
        category: tplCategory.trim(),
        expectedCents,
        assignedCycle: tplCycle,
        dueDay: Number(tplDueDay),
        cadence: tplCadence,
        dueMonth: tplCadence === "annual" ? Number(tplDueMonth) : null,
        accountId: "acc-checking",
        counterpartyAccountId: tplType === "Transfer" ? tplCounterparty : null,
      });
      setTplName("");
      setTplAmount("");
      setNotice(t("manage.savedNotice"));
      await Promise.all([loadAll(), onMutated()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save obligation");
    }
  }

  async function handleUpdateTemplateAmount(tpl: TemplateView) {
    setError(null);
    setNotice(null);
    try {
      const raw = tplEdits[tpl.id];
      const expectedCents = raw !== undefined ? Math.round(Number(raw) * 100) : tpl.expectedCents;
      await api.updateTemplate(tpl.id, { expectedCents, isActive: true });
      setNotice(t("manage.savedNotice"));
      await Promise.all([loadAll(), onMutated()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update obligation");
    }
  }

  async function handleToggleTemplate(tpl: TemplateView) {
    setError(null);
    try {
      if (tpl.isActive) {
        await api.deleteTemplate(tpl.id);
      } else {
        await api.updateTemplate(tpl.id, { isActive: true });
      }
      await Promise.all([loadAll(), onMutated()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to toggle obligation");
    }
  }

  return (
    <div className="space-y-6">
      {notice && (
        <p className="rounded-lg bg-emerald-500/15 px-3 py-2 text-xs text-emerald-300">{notice}</p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
          {error}
        </p>
      )}

      {/* Accounts & Cards Section */}
      <SpotlightCard>
        <div className="flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-sky-400" />
          <h2 className="text-base font-semibold">{t("manage.accountsTitle")}</h2>
        </div>
        <p className="mt-1 text-xs text-[var(--text-muted)]">{t("manage.accountsSubtitle")}</p>

        <form
          onSubmit={handleCreateAccount}
          className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
        >
          <input
            type="text"
            required
            placeholder={t("manage.accountNamePlaceholder")}
            value={accName}
            onChange={(e) => setAccName(e.target.value)}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
          />
          <select
            value={accType}
            onChange={(e) => setAccType(e.target.value as "Checking" | "Savings" | "CreditCard")}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
          >
            <option value="Checking">{t("manage.accountType.Checking")}</option>
            <option value="CreditCard">{t("manage.accountType.CreditCard")}</option>
            <option value="Savings">{t("manage.accountType.Savings")}</option>
          </select>
          <input
            type="text"
            placeholder={t("manage.bankPlaceholder")}
            value={accBank}
            onChange={(e) => setAccBank(e.target.value)}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
          />
          <input
            type="number"
            step="0.01"
            placeholder={t("manage.openingPlaceholder")}
            value={accOpening}
            onChange={(e) => setAccOpening(e.target.value)}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs tabular-nums"
          />

          {accType !== "Savings" && (
            <>
              <input
                type="text"
                placeholder={t("manage.providerPlaceholder")}
                value={accProvider}
                onChange={(e) => setAccProvider(e.target.value)}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                maxLength={4}
                placeholder={t("manage.last4Placeholder")}
                value={accLast4}
                onChange={(e) => setAccLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs tabular-nums"
              />
            </>
          )}

          {accType === "CreditCard" && (
            <>
              <input
                type="number"
                min="1"
                max="31"
                placeholder={t("manage.dueDayPlaceholder")}
                value={accDueDay}
                onChange={(e) => setAccDueDay(e.target.value)}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs tabular-nums"
              />
              <input
                type="number"
                min="1"
                max="31"
                placeholder={t("manage.closingDayPlaceholder")}
                value={accClosingDay}
                onChange={(e) => setAccClosingDay(e.target.value)}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs tabular-nums"
              />
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder={t("manage.interestPlaceholder")}
                value={accInterestPct}
                onChange={(e) => setAccInterestPct(e.target.value)}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs tabular-nums"
              />
            </>
          )}

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("manage.addAccountBtn")}
          </button>
        </form>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--text-primary)]">{acc.name}</span>
                <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[10px] text-sky-300">
                  {t(ACC_TYPE_KEY[acc.type])}
                </span>
              </div>
              <p className="mt-2 text-lg font-bold tabular-nums">{formatMoney(acc.balanceCents)}</p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                {[acc.bank, acc.provider, acc.last4 ? `•••• ${acc.last4}` : null]
                  .filter(Boolean)
                  .join(" • ") || "—"}
              </p>
              {acc.type === "CreditCard" && (
                <p className="mt-1 text-[11px] text-amber-300/90 tabular-nums">
                  {t("manage.cardMeta", {
                    due: acc.dueDay ?? 15,
                    close: acc.closingDay ?? 17,
                    rate: ((acc.monthlyInterestBps ?? 200) / 100).toFixed(2),
                  })}
                </p>
              )}
            </div>
          ))}
        </div>
      </SpotlightCard>

      {/* Recurring Obligations (Templates) Section */}
      <SpotlightCard>
        <div className="flex items-center gap-2">
          <Repeat className="h-4 w-4 text-emerald-400" />
          <h2 className="text-base font-semibold">{t("manage.templatesTitle")}</h2>
        </div>
        <p className="mt-1 text-xs text-[var(--text-muted)]">{t("manage.templatesSubtitle")}</p>

        <form
          onSubmit={handleCreateTemplate}
          className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
        >
          <input
            type="text"
            required
            placeholder={t("manage.templateNamePlaceholder")}
            value={tplName}
            onChange={(e) => setTplName(e.target.value)}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
          />
          <select
            value={tplType}
            onChange={(e) => setTplType(e.target.value as "RealExpense" | "Transfer")}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
          >
            <option value="RealExpense">{t("txType.RealExpense")}</option>
            <option value="Transfer">{t("txType.Transfer")}</option>
          </select>
          <input
            type="text"
            required
            placeholder={t("ledger.categoryPlaceholder")}
            value={tplCategory}
            onChange={(e) => setTplCategory(e.target.value)}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
          />
          <input
            type="number"
            step="0.01"
            min="0"
            required
            placeholder={t("ledger.amountPlaceholder")}
            value={tplAmount}
            onChange={(e) => setTplAmount(e.target.value)}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs tabular-nums"
          />

          <select
            value={tplCycle}
            onChange={(e) => setTplCycle(e.target.value as "Q15" | "Q30")}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
          >
            <option value="Q15">Q15</option>
            <option value="Q30">Q30</option>
          </select>
          <input
            type="number"
            min="1"
            max="31"
            required
            placeholder={t("manage.dueDayPlaceholder")}
            value={tplDueDay}
            onChange={(e) => setTplDueDay(e.target.value)}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs tabular-nums"
          />
          <select
            value={tplCadence}
            onChange={(e) => setTplCadence(e.target.value as "semi_monthly" | "monthly" | "annual")}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
          >
            <option value="semi_monthly">{t("manage.cadence.semi_monthly")}</option>
            <option value="monthly">{t("manage.cadence.monthly")}</option>
            <option value="annual">{t("manage.cadence.annual")}</option>
          </select>

          {tplCadence === "annual" && (
            <input
              type="number"
              min="1"
              max="12"
              value={tplDueMonth}
              onChange={(e) => setTplDueMonth(e.target.value)}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs tabular-nums"
            />
          )}

          {tplType === "Transfer" && (
            <select
              value={tplCounterparty}
              onChange={(e) => setTplCounterparty(e.target.value)}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
            >
              {accounts
                .filter((a) => a.id !== "acc-checking")
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {t("ledger.toAccount", { name: a.name })}
                  </option>
                ))}
            </select>
          )}

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("manage.addTemplateBtn")}
          </button>
        </form>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <th className="py-2">{t("obligations.col.obligation")}</th>
                <th className="py-2">{t("mission.col.cycle")}</th>
                <th className="py-2">{t("obligations.col.due")}</th>
                <th className="py-2">{t("obligations.col.type")}</th>
                <th className="py-2 text-right">{t("obligations.col.baseline")}</th>
                <th className="py-2 text-right">{t("obligations.col.action")}</th>
              </tr>
            </thead>
            <tbody>
              {templates.map((tpl) => {
                const defaultVal = (tpl.expectedCents / 100).toFixed(2);
                return (
                  <tr
                    key={tpl.id}
                    className={`border-b border-[var(--border-subtle)]/40 ${
                      tpl.isActive ? "" : "opacity-50"
                    }`}
                  >
                    <td className="py-2 font-medium">{tpl.name}</td>
                    <td className="py-2">
                      {tpl.assignedCycle} ({t(CADENCE_KEY[tpl.cadence])})
                    </td>
                    <td className="py-2 text-[var(--text-muted)]">
                      {t("manage.dueDayLabel", { day: tpl.dueDay })}
                    </td>
                    <td className="py-2 text-[var(--text-muted)]">
                      {tpl.type === "Transfer" ? t("txType.Transfer") : t("txType.RealExpense")}
                    </td>
                    <td className="py-2 text-right">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={tplEdits[tpl.id] ?? defaultVal}
                        onChange={(e) =>
                          setTplEdits((prev) => ({ ...prev, [tpl.id]: e.target.value }))
                        }
                        className="w-24 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-right text-xs"
                      />
                    </td>
                    <td className="py-2 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleUpdateTemplateAmount(tpl)}
                          className="rounded bg-sky-500/20 px-2 py-1 text-sky-300 hover:bg-sky-500/30"
                        >
                          {t("manage.saveBtn")}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleTemplate(tpl)}
                          className="rounded border border-[var(--border-subtle)] px-2 py-1 text-[var(--text-muted)] hover:text-white"
                        >
                          {tpl.isActive ? t("manage.deactivateBtn") : t("manage.activateBtn")}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SpotlightCard>
    </div>
  );
}
