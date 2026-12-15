import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { SpotlightCard } from "../components/ui/spotlight-card";
import { useI18n } from "../i18n";
import { type CarryoverRuleView, api } from "../lib/api";
import { formatMoney } from "../lib/utils";

export function RulesPage({ onMutated }: { onMutated: () => Promise<void> }) {
  const { t } = useI18n();
  const [rules, setRules] = useState<CarryoverRuleView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [targetMonth, setTargetMonth] = useState("12");
  const [targetHalf, setTargetHalf] = useState<"Q15" | "Q30">("Q15");
  const [currentNetDollars, setCurrentNetDollars] = useState("534.00");
  const [reserveDollars, setReserveDollars] = useState("534.00");
  const [releaseDay, setReleaseDay] = useState("30");

  const loadRules = useCallback(async () => {
    try {
      setError(null);
      const res = await api.getRules();
      setRules(res.carryoverRules);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.loadDashboard"));
    }
  }, [t]);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const currentCents = Math.round(Number(currentNetDollars) * 100);
    const reserveCents = Math.round(Number(reserveDollars) * 100);
    if (!name.trim() || !Number.isFinite(currentCents) || !Number.isFinite(reserveCents)) {
      setError(t("ledger.invalidAmount"));
      return;
    }
    try {
      await api.createCarryoverRule({
        name: name.trim(),
        targetMonth: Number(targetMonth) || 12,
        targetHalf,
        expectedCurrentCycleNetCents: currentCents,
        expectedNextCycleReserveCents: reserveCents,
        releaseDay: Number(releaseDay) || 30,
        isActive: true,
      });
      setName("");
      setNotice(t("manage.savedNotice"));
      await Promise.all([loadRules(), onMutated()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.loadDashboard"));
    }
  }

  async function handleToggle(rule: CarryoverRuleView) {
    setError(null);
    try {
      await api.updateCarryoverRule(rule.id, { isActive: !rule.isActive });
      await Promise.all([loadRules(), onMutated()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.loadDashboard"));
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      await api.deleteCarryoverRule(id);
      await Promise.all([loadRules(), onMutated()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.loadDashboard"));
    }
  }

  return (
    <SpotlightCard>
      <h2 className="text-base font-semibold">{t("rules.title")}</h2>
      <p className="mt-1 text-xs text-[var(--text-muted)]">{t("rules.subtitle")}</p>

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
          {error}
        </p>
      )}
      {notice && (
        <p className="mt-3 rounded-lg bg-emerald-500/15 px-3 py-2 text-xs text-emerald-300">
          {notice}
        </p>
      )}

      <form onSubmit={handleCreate} className="mt-4 grid gap-3 md:grid-cols-3">
        <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)] md:col-span-2">
          <span>{t("rules.namePlaceholder")}</span>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("rules.namePlaceholder")}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
          <span>{t("rules.halfLabel")}</span>
          <select
            value={targetHalf}
            onChange={(e) => setTargetHalf(e.target.value as "Q15" | "Q30")}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            <option value="Q15">Q15</option>
            <option value="Q30">Q30</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
          <span>{t("rules.monthLabel")}</span>
          <input
            type="number"
            min="1"
            max="12"
            value={targetMonth}
            onChange={(e) => setTargetMonth(e.target.value)}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] tabular-nums"
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
          <span>{t("rules.currentNetLabel")}</span>
          <input
            type="number"
            step="0.01"
            min="0"
            value={currentNetDollars}
            onChange={(e) => setCurrentNetDollars(e.target.value)}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] tabular-nums"
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
          <span>{t("rules.reserveLabel")}</span>
          <input
            type="number"
            step="0.01"
            min="0"
            value={reserveDollars}
            onChange={(e) => setReserveDollars(e.target.value)}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] tabular-nums"
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
          <span>{t("rules.releaseDayLabel")}</span>
          <input
            type="number"
            min="1"
            max="31"
            value={releaseDay}
            onChange={(e) => setReleaseDay(e.target.value)}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] tabular-nums"
          />
        </label>
        <div className="flex items-end md:col-span-2">
          <button
            type="submit"
            className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            {t("rules.addBtn")}
          </button>
        </div>
      </form>

      <div className="mt-6 space-y-2.5">
        {rules.length === 0 ? (
          <p className="py-4 text-center text-xs text-[var(--text-muted)]">{t("rules.empty")}</p>
        ) : (
          rules.map((rule) => (
            <div
              key={rule.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 text-xs"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[var(--text-primary)]">{rule.name}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      rule.isActive
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-slate-600/30 text-slate-400"
                    }`}
                  >
                    {rule.isActive ? t("rules.activeBadge") : t("rules.inactiveBadge")}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[var(--text-muted)] tabular-nums">
                  {t("rules.metaLine", {
                    month: rule.targetMonth,
                    half: rule.targetHalf,
                    net: formatMoney(rule.expectedCurrentCycleNetCents),
                    reserve: formatMoney(rule.expectedNextCycleReserveCents),
                    day: rule.releaseDay,
                  })}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleToggle(rule)}
                  className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] hover:border-sky-400/50"
                >
                  {rule.isActive ? t("manage.deactivateBtn") : t("manage.activateBtn")}
                </button>
                <button
                  type="button"
                  aria-label={t("rules.deleteBtn")}
                  onClick={() => void handleDelete(rule.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] text-rose-300 hover:border-rose-400/50"
                >
                  <Trash2 className="h-3 w-3" />
                  {t("rules.deleteBtn")}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </SpotlightCard>
  );
}
