import { FileUp, X } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../i18n";
import {
  type AccountView,
  type OfxPreviewItemView,
  type OfxPreviewResponseView,
  api,
} from "../lib/api";
import { formatMoney } from "../lib/utils";

type Decision = "import" | "skip" | "replace" | "keep_distinct";

export function OfxImportModal({
  accounts,
  onClose,
  onImported,
}: {
  accounts: AccountView[];
  onClose: () => void;
  onImported: (notice: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const [accountId, setAccountId] = useState(
    accounts.find((a) => a.type === "Checking")?.id ?? accounts[0]?.id ?? "acc-checking",
  );
  const [preview, setPreview] = useState<OfxPreviewResponseView | null>(null);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [types, setTypes] = useState<Record<string, "Income" | "RealExpense" | "Transfer">>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFileChange(file: File) {
    setBusy(true);
    setError(null);
    try {
      const res = await api.previewOfxImport(file, accountId);
      setPreview(res);
      const nextDecisions: Record<string, Decision> = {};
      const nextTypes: Record<string, "Income" | "RealExpense" | "Transfer"> = {};
      for (const item of res.items) {
        nextDecisions[item.fitId] = item.defaultDecision;
        nextTypes[item.fitId] = item.suggestedType;
      }
      setDecisions(nextDecisions);
      setTypes(nextTypes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "OFX parse failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleCommit() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const payloadItems = preview.items.map((item: OfxPreviewItemView) => {
        const decision = decisions[item.fitId] ?? item.defaultDecision;
        const type = types[item.fitId] ?? item.suggestedType;
        return {
          fitId: item.fitId,
          postedOn: item.postedOn,
          amountCents: item.amountCents,
          type,
          category: item.suggestedCategory,
          description: item.memo,
          counterpartyAccountId: type === "Transfer" ? item.suggestedCounterpartyAccountId : null,
          decision,
          replaceTransactionId: decision === "replace" ? (item.matchedExisting?.id ?? null) : null,
        };
      });

      const res = await api.commitOfxImport({
        accountId: preview.accountId,
        items: payloadItems,
      });

      await onImported(
        t("ofx.resultNotice", {
          imported: res.importedCount,
          replaced: res.replacedCount,
          skipped: res.skippedCount,
        }),
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "OFX commit failed");
    } finally {
      setBusy(false);
    }
  }

  function statusBadge(status: OfxPreviewItemView["duplicateStatus"]) {
    if (status === "exact_fitid") {
      return (
        <span className="rounded-full bg-slate-600/40 px-2 py-0.5 text-[10px] text-slate-300">
          {t("ofx.status.exact_fitid")}
        </span>
      );
    }
    if (status === "potential_duplicate") {
      return (
        <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-medium text-amber-300">
          {t("ofx.status.potential_duplicate")}
        </span>
      );
    }
    return (
      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
        {t("ofx.status.new")}
      </span>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h2 className="text-base font-semibold">{t("ofx.title")}</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">{t("ofx.subtitle")}</p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
            <span>{t("ofx.accountLabel")}</span>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-medium text-sky-300 hover:bg-sky-500/25">
            <FileUp className="h-4 w-4" />
            {t("ofx.fileLabel")}
            <input
              type="file"
              accept=".ofx,.OFX,.qfx,.QFX"
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFileChange(file);
              }}
            />
          </label>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300"
          >
            {error}
          </p>
        )}

        {preview && (
          <>
            <p className="mt-3 text-xs text-[var(--text-muted)] tabular-nums">
              {t("ofx.bankMeta", {
                bank: preview.bankId ?? "—",
                account: preview.bankAccountId ?? "—",
                balance:
                  preview.ledgerBalanceCents !== null
                    ? formatMoney(preview.ledgerBalanceCents)
                    : "—",
              })}
            </p>

            <div className="mt-3 flex-1 overflow-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                    <th className="px-2 py-2">{t("ledger.col.date")}</th>
                    <th className="px-2 py-2">{t("ledger.col.description")}</th>
                    <th className="px-2 py-2 text-right">{t("ledger.col.amount")}</th>
                    <th className="px-2 py-2">{t("ledger.col.type")}</th>
                    <th className="px-2 py-2">{t("obligations.col.status")}</th>
                    <th className="px-2 py-2">{t("obligations.col.action")}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.items.map((item) => (
                    <tr key={item.fitId} className="border-b border-[var(--border-subtle)]/40">
                      <td className="px-2 py-2 text-[var(--text-muted)]">{item.postedOn}</td>
                      <td className="px-2 py-2">
                        <div className="max-w-xs truncate font-medium" title={item.memo}>
                          {item.memo}
                        </div>
                        {item.matchedExisting && (
                          <div className="text-[10px] text-amber-300/90">
                            {t("ofx.matchedHint", {
                              desc: item.matchedExisting.description,
                              date: item.matchedExisting.occurredOn,
                            })}
                          </div>
                        )}
                      </td>
                      <td
                        className={`px-2 py-2 text-right font-semibold ${
                          item.amountCents >= 0 ? "text-emerald-400" : "text-rose-300"
                        }`}
                      >
                        {formatMoney(item.amountCents)}
                      </td>
                      <td className="px-2 py-2">
                        <select
                          value={types[item.fitId] ?? item.suggestedType}
                          onChange={(e) =>
                            setTypes((prev) => ({
                              ...prev,
                              [item.fitId]: e.target.value as "Income" | "RealExpense" | "Transfer",
                            }))
                          }
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-1 text-[11px]"
                        >
                          <option value="RealExpense">{t("txType.RealExpense")}</option>
                          <option value="Income">{t("txType.Income")}</option>
                          <option value="Transfer">{t("txType.Transfer")}</option>
                        </select>
                      </td>
                      <td className="px-2 py-2">{statusBadge(item.duplicateStatus)}</td>
                      <td className="px-2 py-2">
                        <select
                          value={decisions[item.fitId] ?? item.defaultDecision}
                          onChange={(e) =>
                            setDecisions((prev) => ({
                              ...prev,
                              [item.fitId]: e.target.value as Decision,
                            }))
                          }
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px]"
                        >
                          <option value="import">{t("ofx.decision.import")}</option>
                          <option value="skip">{t("ofx.decision.skip")}</option>
                          {item.matchedExisting && (
                            <option value="replace">{t("ofx.decision.replace")}</option>
                          )}
                          {item.duplicateStatus !== "new" && (
                            <option value="keep_distinct">{t("ofx.decision.keep_distinct")}</option>
                          )}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs hover:border-slate-400"
              >
                {t("manage.cancelBtn")}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCommit()}
                className="rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                {t("ofx.commitBtn")}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
