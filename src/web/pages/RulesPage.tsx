import { Card } from "@/components/legacy-card";
import { Dialog } from "@/components/legacy-dialog";
import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { useI18n } from "../i18n";
import { type CarryoverRuleView, api } from "../lib/api";

const controlClass = "w-full min-w-0 rounded-lg border border-line bg-elevated px-3 py-2 text-sm";
const labelClass = "flex min-w-0 flex-col gap-1 text-sm text-muted-foreground";
const primaryButtonClass =
  "rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50";
const secondaryButtonClass =
  "rounded-lg border border-line px-3 py-2 text-sm hover:bg-elevated disabled:opacity-50";
const headCellClass = "px-3 py-2 font-medium";
const cellClass = "px-3 py-2";

const autofocusOnMount = (element: HTMLElement | null) => element?.setAttribute("autofocus", "");

export function RulesPage({ onMutated }: { onMutated: () => Promise<void> }) {
  const { t, money, date } = useI18n();
  const tableHeadingId = useId();
  const [rules, setRules] = useState<CarryoverRuleView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [ruleToDelete, setRuleToDelete] = useState<CarryoverRuleView | null>(null);

  const [name, setName] = useState("");
  const [targetMonth, setTargetMonth] = useState("12");
  const [targetHalf, setTargetHalf] = useState<"Q15" | "Q30">("Q15");
  const [currentNetDollars, setCurrentNetDollars] = useState("534.00");
  const [reserveDollars, setReserveDollars] = useState("534.00");
  const [releaseDay, setReleaseDay] = useState("30");

  const describeError = useCallback(
    (err: unknown) => (err instanceof Error ? err.message : t("records.requestFailed")),
    [t],
  );

  const loadRules = useCallback(async () => {
    try {
      const res = await api.getRules();
      setRules(res.carryoverRules);
    } catch (err) {
      setError(describeError(err));
    }
  }, [describeError]);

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
      setError(t("rules.invalidInput"));
      return;
    }
    setCreating(true);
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
      setNotice(t("rules.savedNotice"));
      await Promise.all([loadRules(), onMutated()]);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setCreating(false);
    }
  }

  async function handleToggle(rule: CarryoverRuleView) {
    setError(null);
    setNotice(null);
    setBusyRuleId(rule.id);
    try {
      await api.updateCarryoverRule(rule.id, { isActive: !rule.isActive });
      await Promise.all([loadRules(), onMutated()]);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusyRuleId(null);
    }
  }

  async function confirmDelete() {
    if (!ruleToDelete) return;
    const rule = ruleToDelete;
    setRuleToDelete(null);
    setError(null);
    setNotice(null);
    setBusyRuleId(rule.id);
    try {
      await api.deleteCarryoverRule(rule.id);
      await Promise.all([loadRules(), onMutated()]);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusyRuleId(null);
    }
  }

  const monthName = (month: number) =>
    date(`2000-${String(month).padStart(2, "0")}-15`, { month: "long" });

  return (
    <Card>
      <h2 id={tableHeadingId} className="text-base font-semibold">
        {t("rules.title")}
      </h2>

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {notice && (
        <output className="mt-3 block rounded-lg bg-positive/10 px-3 py-2 text-sm text-positive">
          {notice}
        </output>
      )}

      <form onSubmit={handleCreate} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className={`${labelClass} lg:col-span-2`}>
          <span>{t("rules.nameLabel")}</span>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("rules.namePlaceholder")}
            className={controlClass}
          />
        </label>
        <label className={labelClass}>
          <span>{t("rules.halfLabel")}</span>
          <select
            value={targetHalf}
            onChange={(e) => setTargetHalf(e.target.value as "Q15" | "Q30")}
            className={controlClass}
          >
            <option value="Q15">Q15</option>
            <option value="Q30">Q30</option>
          </select>
        </label>

        <label className={labelClass}>
          <span>{t("rules.monthLabel")}</span>
          <input
            type="number"
            inputMode="numeric"
            min="1"
            max="12"
            value={targetMonth}
            onChange={(e) => setTargetMonth(e.target.value)}
            className={`${controlClass} tabular-nums`}
          />
        </label>
        <label className={labelClass}>
          <span>{t("rules.currentNetLabel")}</span>
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={currentNetDollars}
            onChange={(e) => setCurrentNetDollars(e.target.value)}
            className={`${controlClass} tabular-nums`}
          />
        </label>
        <label className={labelClass}>
          <span>{t("rules.reserveLabel")}</span>
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={reserveDollars}
            onChange={(e) => setReserveDollars(e.target.value)}
            className={`${controlClass} tabular-nums`}
          />
        </label>
        <label className={labelClass}>
          <span>{t("rules.releaseDayLabel")}</span>
          <input
            type="number"
            inputMode="numeric"
            min="1"
            max="31"
            value={releaseDay}
            onChange={(e) => setReleaseDay(e.target.value)}
            className={`${controlClass} tabular-nums`}
          />
        </label>
        <div className="flex items-end sm:col-span-2 lg:col-span-2">
          <button type="submit" disabled={creating} className={primaryButtonClass}>
            {creating ? t("rules.adding") : t("rules.addBtn")}
          </button>
        </div>
      </form>

      {rules.length === 0 ? (
        <p className="mt-6 py-4 text-center text-sm text-muted-foreground">{t("rules.empty")}</p>
      ) : (
        <section aria-labelledby={tableHeadingId} className="mt-6 relative overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-muted-foreground">
                <th scope="col" className={headCellClass}>
                  {t("rules.col.name")}
                </th>
                <th scope="col" className={headCellClass}>
                  {t("rules.col.cycle")}
                </th>
                <th scope="col" className={`${headCellClass} text-right`}>
                  {t("rules.col.net")}
                </th>
                <th scope="col" className={`${headCellClass} text-right`}>
                  {t("rules.col.reserve")}
                </th>
                <th scope="col" className={headCellClass}>
                  {t("rules.col.release")}
                </th>
                <th scope="col" className={headCellClass}>
                  {t("rules.col.status")}
                </th>
                <th scope="col" className={headCellClass}>
                  <span className="sr-only">{t("rules.col.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={rule.id} className="border-b border-line/60">
                  <td className={`${cellClass} max-w-64 break-words font-medium`}>{rule.name}</td>
                  <td className={`${cellClass} whitespace-nowrap`}>
                    {monthName(rule.targetMonth)} {rule.targetHalf}
                  </td>
                  <td className={`${cellClass} whitespace-nowrap text-right tabular-nums`}>
                    {money(rule.expectedCurrentCycleNetCents)}
                  </td>
                  <td className={`${cellClass} whitespace-nowrap text-right tabular-nums`}>
                    {money(rule.expectedNextCycleReserveCents)}
                  </td>
                  <td className={`${cellClass} whitespace-nowrap tabular-nums`}>
                    {t("rules.dayValue", { day: rule.releaseDay })}
                  </td>
                  <td className={cellClass}>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        rule.isActive
                          ? "bg-positive/10 text-positive"
                          : "bg-elevated text-muted-foreground"
                      }`}
                    >
                      {rule.isActive ? t("rules.activeBadge") : t("rules.inactiveBadge")}
                    </span>
                  </td>
                  <td className={cellClass}>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={busyRuleId === rule.id}
                        onClick={() => void handleToggle(rule)}
                        className={secondaryButtonClass}
                      >
                        {rule.isActive ? t("rules.deactivateBtn") : t("rules.activateBtn")}
                        <span className="sr-only"> {rule.name}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyRuleId === rule.id}
                        onClick={() => setRuleToDelete(rule)}
                        className={`${secondaryButtonClass} inline-flex items-center gap-1.5 text-danger`}
                      >
                        <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {t("rules.deleteBtn")}
                        <span className="sr-only"> {rule.name}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <Dialog
        open={ruleToDelete !== null}
        onClose={() => setRuleToDelete(null)}
        title={t("rules.deleteTitle")}
      >
        <div className="space-y-4 p-5">
          {ruleToDelete && (
            <p className="text-sm break-words">
              {t("rules.deleteBody", { name: ruleToDelete.name })}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              ref={autofocusOnMount}
              onClick={() => setRuleToDelete(null)}
              className={secondaryButtonClass}
            >
              {t("records.cancel")}
            </button>
            <button
              type="button"
              onClick={() => void confirmDelete()}
              className="rounded-lg bg-danger px-4 py-2 text-sm font-medium text-primary-foreground"
            >
              {t("rules.deleteBtn")}
            </button>
          </div>
        </div>
      </Dialog>
    </Card>
  );
}
