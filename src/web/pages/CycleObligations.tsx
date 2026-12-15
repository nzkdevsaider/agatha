import { AlertTriangle, CheckCircle2, FileCheck, Plus, Upload } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { SpotlightCard } from "../components/ui/spotlight-card";
import { useI18n } from "../i18n";
import type { TranslationKey } from "../i18n/en";
import {
  type DashboardView,
  type ObligationTypeView,
  type ObligationView,
  type TemplateView,
  api,
} from "../lib/api";
import { formatMoney } from "../lib/utils";

const TYPE_KEY: Record<ObligationView["type"], TranslationKey> = {
  RealExpense: "txType.RealExpense",
  Transfer: "txType.Transfer",
};

const SYSTEM_TYPE_KEYS: Record<string, TranslationKey> = {
  services: "obligations.typeSystem.services",
  subscriptions: "obligations.typeSystem.subscriptions",
  cards: "obligations.typeSystem.cards",
};

export function CycleObligations({
  dashboard,
  onMutated,
}: {
  dashboard: DashboardView;
  onMutated: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [amountOverrides, setAmountOverrides] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Zone 3: Extensible types + template CRUD state
  const [obligationTypes, setObligationTypes] = useState<ObligationTypeView[]>([]);
  const [templates, setTemplates] = useState<TemplateView[]>([]);
  const [newTypeName, setNewTypeName] = useState("");
  const [showNewTypeForm, setShowNewTypeForm] = useState(false);

  // Create form state
  const [name, setName] = useState("");
  const [obligationTypeId, setObligationTypeId] = useState("type-services");
  const [assignedCycle, setAssignedCycle] = useState<"Q15" | "Q30">("Q15");
  const [dueDay, setDueDay] = useState("15");
  const [maxGraceDays, setMaxGraceDays] = useState("0");
  const [cadence, setCadence] = useState<"semi_monthly" | "monthly" | "annual">("monthly");
  const [dueMonth, setDueMonth] = useState("10");
  const [expectedDollars, setExpectedDollars] = useState("");
  const [category, setCategory] = useState("Utilities");

  // Card-specific fields when selected type has handlerKind === 'card'
  const [cardLinkMode, setCardLinkMode] = useState<"existing" | "new">("existing");
  const [linkedAccountId, setLinkedAccountId] = useState("acc-credit");
  const [cardBank, setCardBank] = useState("");
  const [cardProvider, setCardProvider] = useState("VISA");
  const [cardLast4, setCardLast4] = useState("");
  const [cardClosingDay, setCardClosingDay] = useState("17");
  const [cardInterestPct, setCardInterestPct] = useState("2");
  const [cardOpeningDollars, setCardOpeningDollars] = useState("0");

  // Inline edit state for existing templates
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    name: string;
    assignedCycle: "Q15" | "Q30";
    dueDay: string;
    maxGraceDays: string;
    obligationTypeId: string;
    expectedDollars: string;
  } | null>(null);

  const loadMeta = useCallback(async () => {
    try {
      const [typesRes, tplRes] = await Promise.all([api.getObligationTypes(), api.getTemplates()]);
      setObligationTypes(typesRes.items);
      setTemplates(tplRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.loadDashboard"));
    }
  }, [t]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  function localizeTypeName(slug: string, fallbackName: string): string {
    const key = SYSTEM_TYPE_KEYS[slug];
    return key ? t(key) : fallbackName;
  }

  function renderStatusLabel(ob: ObligationView): string {
    if (ob.status === "GracePeriod") {
      if (ob.graceDaysRemaining === 0) return t("status.GracePeriodToday");
      if (ob.graceDaysRemaining === 1) return t("status.GracePeriodOne");
      return t("status.GracePeriod", { days: ob.graceDaysRemaining ?? 0 });
    }
    const map: Record<Exclude<ObligationView["status"], "GracePeriod">, TranslationKey> = {
      Upcoming: "status.Upcoming",
      Due: "status.Due",
      Overdue: "status.Overdue",
      PaidUnverified: "status.PaidUnverified",
      PaidWithProof: "status.PaidWithProof",
      Reconciled: "status.Reconciled",
    };
    return t(map[ob.status]);
  }

  function statusBadgeClasses(status: ObligationView["status"]): string {
    if (status === "Overdue") return "bg-rose-500/20 text-rose-300";
    if (status === "GracePeriod") return "bg-amber-500/20 text-amber-300";
    if (status === "Due") return "bg-sky-500/20 text-sky-300";
    return "bg-[var(--bg-elevated)] text-[var(--text-primary)]";
  }

  async function handlePay(ob: ObligationView, file?: File) {
    setBusyId(ob.id);
    setError(null);
    try {
      let receiptId: string | undefined;
      if (file) {
        const uploaded = await api.uploadReceipt(file);
        receiptId = uploaded.id;
      }
      const rawAmount = amountOverrides[ob.id];
      const actualCents = rawAmount ? Math.round(Number(rawAmount) * 100) : ob.expectedCents;

      await api.payObligation(ob.id, {
        actualCents,
        paidOn: dashboard.today,
        accountId: ob.accountId,
        counterpartyAccountId: ob.counterpartyAccountId ?? undefined,
        receiptId,
      });
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("obligations.payFailed"));
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateType(e: React.FormEvent) {
    e.preventDefault();
    if (!newTypeName.trim()) return;
    setError(null);
    try {
      const res = await api.createObligationType({ name: newTypeName.trim() });
      setObligationTypes((prev) => [...prev, res.item]);
      setObligationTypeId(res.item.id);
      setNewTypeName("");
      setShowNewTypeForm(false);
      setNotice(t("manage.savedNotice"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.loadDashboard"));
    }
  }

  const selectedTypeObj = obligationTypes.find((ot) => ot.id === obligationTypeId);
  const isCardType = selectedTypeObj?.handlerKind === "card";

  async function handleCreateTemplate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const parsedCents = Math.round(Number(expectedDollars) * 100);
    if (!name.trim() || !Number.isFinite(parsedCents) || parsedCents < 0) {
      setError(t("ledger.invalidAmount"));
      return;
    }

    try {
      const basePayload = {
        name: name.trim(),
        type: (isCardType ? "Transfer" : "RealExpense") as "RealExpense" | "Transfer",
        category: isCardType ? "Debt" : category.trim() || "Utilities",
        expectedCents: parsedCents,
        assignedCycle,
        dueDay: Number(dueDay) || 15,
        maxGraceDays: Math.min(30, Math.max(0, Number(maxGraceDays) || 0)),
        cadence,
        dueMonth: cadence === "annual" ? Number(dueMonth) || 1 : null,
        accountId: "acc-checking",
        obligationTypeId,
      };

      if (isCardType) {
        if (cardLinkMode === "existing") {
          await api.createTemplate({
            ...basePayload,
            linkedAccountId,
          });
        } else {
          const openingCents = Math.round(Number(cardOpeningDollars || "0") * 100);
          await api.createTemplate({
            ...basePayload,
            cardAccount: {
              name: name.trim(),
              type: "CreditCard",
              openingBalanceCents: openingCents > 0 ? -openingCents : openingCents,
              bank: cardBank.trim() || null,
              provider: cardProvider.trim() || null,
              last4: cardLast4.trim().length === 4 ? cardLast4.trim() : null,
              dueDay: Number(dueDay) || 15,
              closingDay: Number(cardClosingDay) || 17,
              monthlyInterestBps: Math.round(Number(cardInterestPct || "0") * 100),
            },
          });
        }
      } else {
        await api.createTemplate(basePayload);
      }

      setName("");
      setExpectedDollars("");
      setMaxGraceDays("0");
      setCardLast4("");
      setNotice(t("manage.savedNotice"));
      await Promise.all([loadMeta(), onMutated()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.loadDashboard"));
    }
  }

  function startEdit(tpl: TemplateView) {
    setEditingId(tpl.id);
    setEditDraft({
      name: tpl.name,
      assignedCycle: tpl.assignedCycle,
      dueDay: String(tpl.dueDay),
      maxGraceDays: String(tpl.maxGraceDays ?? 0),
      obligationTypeId: tpl.obligationTypeId ?? "type-services",
      expectedDollars: (tpl.expectedCents / 100).toFixed(2),
    });
  }

  async function saveEdit(tplId: string) {
    if (!editDraft) return;
    setError(null);
    setNotice(null);
    try {
      await api.updateTemplate(tplId, {
        name: editDraft.name.trim(),
        assignedCycle: editDraft.assignedCycle,
        dueDay: Number(editDraft.dueDay) || 15,
        maxGraceDays: Math.min(30, Math.max(0, Number(editDraft.maxGraceDays) || 0)),
        obligationTypeId: editDraft.obligationTypeId,
        expectedCents: Math.round(Number(editDraft.expectedDollars) * 100),
      });
      setEditingId(null);
      setEditDraft(null);
      setNotice(t("manage.savedNotice"));
      await Promise.all([loadMeta(), onMutated()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.loadDashboard"));
    }
  }

  async function toggleTemplateActive(tpl: TemplateView) {
    setError(null);
    try {
      await api.updateTemplate(tpl.id, { isActive: !tpl.isActive });
      await Promise.all([loadMeta(), onMutated()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.loadDashboard"));
    }
  }

  function renderObligationRows(items: ObligationView[]) {
    return items.map((ob) => {
      const isPaid =
        ob.status === "PaidWithProof" ||
        ob.status === "PaidUnverified" ||
        ob.status === "Reconciled";
      const defaultDollars = (ob.expectedCents / 100).toFixed(2);
      return (
        <tr key={ob.id} className="border-b border-[var(--border-subtle)]/50">
          <td className="px-3 py-2.5">
            <div className="font-medium">{ob.name}</div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {localizeTypeName(ob.obligationTypeSlug, ob.obligationTypeName)}
              {ob.maxGraceDays > 0 &&
                ` • ${t("obligations.graceDaysShort", { days: ob.maxGraceDays })}`}
            </div>
          </td>
          <td className="px-3 py-2.5 text-[var(--text-muted)]">{ob.dueDate}</td>
          <td className="px-3 py-2.5 text-xs text-[var(--text-muted)]">{t(TYPE_KEY[ob.type])}</td>
          <td className="px-3 py-2.5 text-right">{formatMoney(ob.expectedCents)}</td>
          <td className="px-3 py-2.5 text-right">
            {isPaid ? (
              formatMoney(ob.actualCents ?? ob.expectedCents)
            ) : (
              <input
                aria-label={t("obligations.actualAria", { name: ob.name })}
                type="number"
                step="0.01"
                min="0.01"
                value={amountOverrides[ob.id] ?? defaultDollars}
                onChange={(e) =>
                  setAmountOverrides((prev) => ({ ...prev, [ob.id]: e.target.value }))
                }
                className="w-24 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-right text-xs"
              />
            )}
          </td>
          <td className="px-3 py-2.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs ${statusBadgeClasses(ob.status)}`}
            >
              {ob.hasReceipt ? (
                <FileCheck className="h-3.5 w-3.5 text-emerald-400" />
              ) : isPaid ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-amber-400" />
              ) : null}
              {renderStatusLabel(ob)}
            </span>
          </td>
          <td className="px-3 py-2.5 text-right">
            {isPaid ? (
              ob.receiptId ? (
                <a
                  href={`/api/receipts/${ob.receiptId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-sky-400 underline"
                >
                  {t("obligations.viewReceipt")}
                </a>
              ) : (
                <span className="text-xs text-amber-300">{t("obligations.noProof")}</span>
              )
            ) : (
              <div className="inline-flex items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs hover:border-sky-400/50">
                  <Upload className="h-3.5 w-3.5" />
                  {t("obligations.payProof")}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="hidden"
                    disabled={busyId === ob.id}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handlePay(ob, file);
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={busyId === ob.id}
                  onClick={() => void handlePay(ob)}
                  className="rounded-md bg-sky-500 px-2.5 py-1 text-xs font-medium text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  {t("obligations.markPaid")}
                </button>
              </div>
            )}
          </td>
        </tr>
      );
    });
  }

  return (
    <div className="space-y-6">
      {error && (
        <p role="alert" className="rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded-lg bg-emerald-500/15 px-3 py-2 text-xs text-emerald-300">{notice}</p>
      )}

      {/* Zone 1: Pending Obligations from Previous Cycles */}
      {dashboard.pendingPreviousObligations.length > 0 && (
        <SpotlightCard className="border-amber-500/40">
          <div className="flex items-center gap-2 text-amber-300">
            <AlertTriangle className="h-4 w-4" />
            <h2 className="text-base font-semibold">
              {t("obligations.priorTitle", { count: dashboard.priorCycleUnpaidCount })}
            </h2>
          </div>
          <p className="mt-1 text-xs text-[var(--text-muted)]">{t("obligations.priorSubtitle")}</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                  <th className="px-3 py-2">{t("obligations.col.obligation")}</th>
                  <th className="px-3 py-2">{t("obligations.col.due")}</th>
                  <th className="px-3 py-2">{t("obligations.col.type")}</th>
                  <th className="px-3 py-2 text-right">{t("obligations.col.baseline")}</th>
                  <th className="px-3 py-2 text-right">{t("obligations.col.actual")}</th>
                  <th className="px-3 py-2">{t("obligations.col.status")}</th>
                  <th className="px-3 py-2 text-right">{t("obligations.col.action")}</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {renderObligationRows(dashboard.pendingPreviousObligations)}
              </tbody>
            </table>
          </div>
        </SpotlightCard>
      )}

      {/* Zone 2: Current Cycle Obligations */}
      <SpotlightCard>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">
              {t("obligations.title", { cycleId: dashboard.payCycleId })}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">{t("obligations.subtitle")}</p>
          </div>
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            {t("obligations.totalCommitted", {
              amount: formatMoney(dashboard.summary.totalCommittedCents),
            })}
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                <th className="px-3 py-2">{t("obligations.col.obligation")}</th>
                <th className="px-3 py-2">{t("obligations.col.due")}</th>
                <th className="px-3 py-2">{t("obligations.col.type")}</th>
                <th className="px-3 py-2 text-right">{t("obligations.col.baseline")}</th>
                <th className="px-3 py-2 text-right">{t("obligations.col.actual")}</th>
                <th className="px-3 py-2">{t("obligations.col.status")}</th>
                <th className="px-3 py-2 text-right">{t("obligations.col.action")}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">{renderObligationRows(dashboard.obligations)}</tbody>
          </table>
        </div>
      </SpotlightCard>

      {/* Zone 3: Create & Manage All Obligations + Extensible Types */}
      <SpotlightCard>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">{t("obligations.manageTitle")}</h2>
            <p className="text-xs text-[var(--text-muted)]">{t("obligations.manageSubtitle")}</p>
          </div>
          <button
            type="button"
            onClick={() => setShowNewTypeForm((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs hover:border-sky-400/50"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("obligations.addTypeBtn")}
          </button>
        </div>

        {showNewTypeForm && (
          <form onSubmit={handleCreateType} className="mt-3 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={newTypeName}
              onChange={(e) => setNewTypeName(e.target.value)}
              placeholder={t("obligations.newTypePlaceholder")}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-sky-400"
            >
              {t("manage.saveBtn")}
            </button>
          </form>
        )}

        <form onSubmit={handleCreateTemplate} className="mt-4 grid gap-3 md:grid-cols-4">
          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
            <span>{t("obligations.col.obligation")}</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("manage.templateNamePlaceholder")}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
            <span>{t("obligations.typeLabel")}</span>
            <select
              value={obligationTypeId}
              onChange={(e) => setObligationTypeId(e.target.value)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              {obligationTypes.map((ot) => (
                <option key={ot.id} value={ot.id}>
                  {localizeTypeName(ot.slug, ot.name)}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
            <span>{t("mission.col.cycle")}</span>
            <select
              value={assignedCycle}
              onChange={(e) => setAssignedCycle(e.target.value as "Q15" | "Q30")}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              <option value="Q15">Q15</option>
              <option value="Q30">Q30</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
            <span>{t("ledger.amountPlaceholder")}</span>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={expectedDollars}
              onChange={(e) => setExpectedDollars(e.target.value)}
              placeholder="0.00"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] tabular-nums"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
            <span>{t("manage.dueDayPlaceholder")}</span>
            <input
              type="number"
              min="1"
              max="31"
              value={dueDay}
              onChange={(e) => setDueDay(e.target.value)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] tabular-nums"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
            <span>{t("obligations.graceDaysLabel")}</span>
            <input
              type="number"
              min="0"
              max="30"
              value={maxGraceDays}
              onChange={(e) => setMaxGraceDays(e.target.value)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] tabular-nums"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
            <span>{t("obligations.col.type")}</span>
            <select
              value={cadence}
              onChange={(e) => setCadence(e.target.value as "semi_monthly" | "monthly" | "annual")}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              <option value="monthly">{t("manage.cadence.monthly")}</option>
              <option value="semi_monthly">{t("manage.cadence.semi_monthly")}</option>
              <option value="annual">{t("manage.cadence.annual")}</option>
            </select>
          </label>

          {cadence === "annual" ? (
            <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
              <span>{t("rules.monthLabel")}</span>
              <input
                type="number"
                min="1"
                max="12"
                value={dueMonth}
                onChange={(e) => setDueMonth(e.target.value)}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] tabular-nums"
              />
            </label>
          ) : (
            <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
              <span>{t("ledger.categoryPlaceholder")}</span>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder={t("ledger.categoryPlaceholder")}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            </label>
          )}

          {isCardType && (
            <div className="grid gap-3 rounded-lg border border-sky-500/30 bg-[var(--bg-elevated)]/50 p-3 md:col-span-4 md:grid-cols-4">
              <select
                value={cardLinkMode}
                onChange={(e) => setCardLinkMode(e.target.value as "existing" | "new")}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs md:col-span-2"
              >
                <option value="existing">{t("obligations.cardLinkModeExisting")}</option>
                <option value="new">{t("obligations.cardLinkModeNew")}</option>
              </select>

              {cardLinkMode === "existing" ? (
                <select
                  value={linkedAccountId}
                  onChange={(e) => setLinkedAccountId(e.target.value)}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs md:col-span-2"
                >
                  {dashboard.accounts
                    .filter((a) => a.type === "CreditCard" || a.type === "Checking")
                    .map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.type})
                      </option>
                    ))}
                </select>
              ) : (
                <>
                  <input
                    type="text"
                    value={cardBank}
                    onChange={(e) => setCardBank(e.target.value)}
                    placeholder={t("manage.bankPlaceholder")}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={cardProvider}
                    onChange={(e) => setCardProvider(e.target.value)}
                    placeholder={t("manage.providerPlaceholder")}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    maxLength={4}
                    value={cardLast4}
                    onChange={(e) => setCardLast4(e.target.value)}
                    placeholder={t("manage.last4Placeholder")}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs tabular-nums"
                  />
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={cardClosingDay}
                    onChange={(e) => setCardClosingDay(e.target.value)}
                    placeholder={t("manage.closingDayPlaceholder")}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={cardInterestPct}
                    onChange={(e) => setCardInterestPct(e.target.value)}
                    placeholder={t("manage.interestPlaceholder")}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={cardOpeningDollars}
                    onChange={(e) => setCardOpeningDollars(e.target.value)}
                    placeholder={t("manage.openingPlaceholder")}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs tabular-nums"
                  />
                </>
              )}
            </div>
          )}

          <div className="md:col-span-4">
            <button
              type="submit"
              className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              {t("obligations.createBtn")}
            </button>
          </div>
        </form>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <th className="py-2">{t("obligations.col.obligation")}</th>
                <th className="py-2">{t("obligations.typeLabel")}</th>
                <th className="py-2">{t("mission.col.cycle")}</th>
                <th className="py-2">{t("obligations.col.due")}</th>
                <th className="py-2">{t("obligations.graceDaysLabel")}</th>
                <th className="py-2 text-right">{t("obligations.col.baseline")}</th>
                <th className="py-2 text-right">{t("obligations.col.action")}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {templates.map((tpl) => {
                const isEditing = editingId === tpl.id && editDraft !== null;
                const obType = obligationTypes.find((o) => o.id === tpl.obligationTypeId);
                return (
                  <tr
                    key={tpl.id}
                    className={`border-b border-[var(--border-subtle)]/50 ${tpl.isActive ? "" : "opacity-50"}`}
                  >
                    <td className="py-2">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editDraft.name}
                          onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })}
                          className="w-40 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs"
                        />
                      ) : (
                        <span className="font-medium">{tpl.name}</span>
                      )}
                    </td>
                    <td className="py-2">
                      {isEditing ? (
                        <select
                          value={editDraft.obligationTypeId}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, obligationTypeId: e.target.value })
                          }
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs"
                        >
                          {obligationTypes.map((ot) => (
                            <option key={ot.id} value={ot.id}>
                              {localizeTypeName(ot.slug, ot.name)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        localizeTypeName(obType?.slug ?? "services", obType?.name ?? "Services")
                      )}
                    </td>
                    <td className="py-2">
                      {isEditing ? (
                        <select
                          value={editDraft.assignedCycle}
                          onChange={(e) =>
                            setEditDraft({
                              ...editDraft,
                              assignedCycle: e.target.value as "Q15" | "Q30",
                            })
                          }
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs"
                        >
                          <option value="Q15">Q15</option>
                          <option value="Q30">Q30</option>
                        </select>
                      ) : (
                        tpl.assignedCycle
                      )}
                    </td>
                    <td className="py-2">
                      {isEditing ? (
                        <input
                          type="number"
                          min="1"
                          max="31"
                          value={editDraft.dueDay}
                          onChange={(e) => setEditDraft({ ...editDraft, dueDay: e.target.value })}
                          className="w-16 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs"
                        />
                      ) : (
                        t("manage.dueDayLabel", { day: tpl.dueDay })
                      )}
                    </td>
                    <td className="py-2">
                      {isEditing ? (
                        <input
                          type="number"
                          min="0"
                          max="30"
                          value={editDraft.maxGraceDays}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, maxGraceDays: e.target.value })
                          }
                          className="w-16 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs"
                        />
                      ) : (
                        `${tpl.maxGraceDays ?? 0}d`
                      )}
                    </td>
                    <td className="py-2 text-right">
                      {isEditing ? (
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={editDraft.expectedDollars}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, expectedDollars: e.target.value })
                          }
                          className="w-20 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-right text-xs"
                        />
                      ) : (
                        formatMoney(tpl.expectedCents)
                      )}
                    </td>
                    <td className="py-2 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void saveEdit(tpl.id)}
                              className="rounded bg-emerald-500 px-2 py-1 text-[11px] font-semibold text-slate-950"
                            >
                              {t("manage.saveBtn")}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setEditDraft(null);
                              }}
                              className="rounded border border-[var(--border-subtle)] px-2 py-1 text-[11px] hover:border-slate-400"
                            >
                              {t("manage.cancelBtn")}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEdit(tpl)}
                            className="rounded border border-[var(--border-subtle)] px-2 py-1 text-[11px] hover:border-sky-400/50"
                          >
                            {t("manage.editBtn")}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void toggleTemplateActive(tpl)}
                          className="rounded border border-[var(--border-subtle)] px-2 py-1 text-[11px] hover:border-amber-400/50"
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
