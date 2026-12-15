import { Dialog } from "@/components/legacy-dialog";
import { useState } from "react";
import { useI18n } from "../i18n";
import {
  type AccountView,
  type OfxPreviewItemView,
  type OfxPreviewResponseView,
  api,
} from "../lib/api";

type Decision = "import" | "skip" | "replace" | "keep_distinct";
type TxType = "Income" | "RealExpense" | "Transfer";

const controlClass =
  "rounded-lg border border-line bg-elevated px-2.5 py-1.5 text-xs text-fg disabled:opacity-50";

export function OfxImportModal({
  accounts,
  onClose,
  onImported,
}: {
  accounts: AccountView[];
  onClose: () => void;
  onImported: (notice: string) => Promise<void>;
}) {
  const { t, tc, money, date } = useI18n();
  const [accountId, setAccountId] = useState(
    accounts.find((a) => a.type === "Checking")?.id ?? accounts[0]?.id ?? "",
  );
  const [preview, setPreview] = useState<OfxPreviewResponseView | null>(null);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [types, setTypes] = useState<Record<string, TxType>>({});
  const [counterparties, setCounterparties] = useState<Record<string, string>>({});
  const [reading, setReading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statementFile, setStatementFile] = useState<File | null>(null);

  const busy = reading || committing;

  function decisionOf(item: OfxPreviewItemView): Decision {
    return decisions[item.fitId] ?? item.defaultDecision;
  }

  function typeOf(item: OfxPreviewItemView): TxType {
    return types[item.fitId] ?? item.suggestedType;
  }

  function counterpartyOf(item: OfxPreviewItemView): string {
    return counterparties[item.fitId] ?? item.suggestedCounterpartyAccountId ?? "";
  }

  async function previewStatement(file: File, forAccountId: string) {
    setStatementFile(file);
    setReading(true);
    setError(null);
    try {
      const res = await api.previewOfxImport(file, forAccountId);
      setPreview(res);
      setDecisions(Object.fromEntries(res.items.map((item) => [item.fitId, item.defaultDecision])));
      setTypes(Object.fromEntries(res.items.map((item) => [item.fitId, item.suggestedType])));
      setCounterparties({});
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : t("ofx.parseError"));
    } finally {
      setReading(false);
    }
  }

  async function handleCommit() {
    if (!preview) return;
    setCommitting(true);
    setError(null);
    try {
      const res = await api.commitOfxImport({
        accountId: preview.accountId,
        items: preview.items.map((item) => {
          const decision = decisionOf(item);
          const type = typeOf(item);
          return {
            fitId: item.fitId,
            postedOn: item.postedOn,
            amountCents: item.amountCents,
            type,
            category: item.suggestedCategory,
            description: item.memo,
            counterpartyAccountId: type === "Transfer" ? counterpartyOf(item) || null : null,
            decision,
            replaceTransactionId:
              decision === "replace" ? (item.matchedExisting?.id ?? null) : null,
          };
        }),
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
      setError(err instanceof Error ? err.message : t("ofx.commitError"));
    } finally {
      setCommitting(false);
    }
  }

  const statusClass: Record<OfxPreviewItemView["duplicateStatus"], string> = {
    new: "bg-positive/10 text-positive",
    exact_fitid: "bg-elevated text-muted-foreground",
    potential_duplicate: "bg-warning/10 text-warning",
  };

  const importCount = preview ? preview.items.filter((i) => decisionOf(i) !== "skip").length : 0;

  return (
    <Dialog
      open
      onClose={onClose}
      busy={committing}
      title={t("ofx.title")}
      className="w-[min(56rem,calc(100vw-2rem))]"
    >
      <div className="space-y-4 p-5 text-sm">
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex min-w-0 max-w-full flex-col gap-1">
            <label htmlFor="ofx-account" className="text-xs text-muted-foreground">
              {t("ofx.accountLabel")}
            </label>
            <select
              id="ofx-account"
              value={accountId}
              disabled={busy}
              onChange={(e) => {
                setAccountId(e.target.value);
                if (statementFile) void previewStatement(statementFile, e.target.value);
              }}
              className={`${controlClass} max-w-full`}
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor="ofx-file" className="text-xs text-muted-foreground">
              {t("ofx.fileLabel")}
            </label>
            <input
              id="ofx-file"
              type="file"
              accept=".ofx,.qfx"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void previewStatement(file, accountId);
              }}
              className={`${controlClass} max-w-full file:mr-3 file:border-0 file:bg-transparent file:text-xs file:font-medium file:text-primary`}
            />
          </div>
        </div>

        {reading && (
          <output className="block text-xs text-muted-foreground">{t("ofx.reading")}</output>
        )}

        {error && (
          <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        {preview && (
          <>
            <p className="text-xs text-muted-foreground tabular-nums">
              {t("ofx.bankMeta", {
                bank: preview.bankId ?? "-",
                account: preview.bankAccountId ?? "-",
                balance:
                  preview.ledgerBalanceCents !== null ? money(preview.ledgerBalanceCents) : "-",
              })}
            </p>

            {preview.items.length === 0 ? (
              <p className="rounded-lg bg-elevated px-3 py-6 text-center text-xs text-muted-foreground">
                {t("ofx.empty")}
              </p>
            ) : (
              <div className="relative overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums max-sm:block sm:min-w-[44rem]">
                  <thead className="max-sm:hidden">
                    <tr className="border-b border-line text-muted-foreground">
                      <th scope="col" className="px-2 py-2 font-medium">
                        {t("ofx.col.date")}
                      </th>
                      <th scope="col" className="px-2 py-2 font-medium">
                        {t("ofx.col.description")}
                      </th>
                      <th scope="col" className="px-2 py-2 text-right font-medium">
                        {t("ofx.col.amount")}
                      </th>
                      <th scope="col" className="px-2 py-2 font-medium">
                        {t("ofx.col.type")}
                      </th>
                      <th scope="col" className="px-2 py-2 font-medium">
                        {t("ofx.col.status")}
                      </th>
                      <th scope="col" className="px-2 py-2 font-medium">
                        {t("ofx.col.action")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="max-sm:block">
                    {preview.items.map((item) => (
                      <tr
                        key={item.fitId}
                        className="border-b border-line align-top max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:gap-y-1.5 max-sm:py-3"
                      >
                        <td className="whitespace-nowrap px-2 py-2 text-muted-foreground max-sm:order-3 max-sm:p-0">
                          {date(item.postedOn)}
                        </td>
                        <td className="min-w-0 px-2 py-2 max-sm:order-1 max-sm:p-0">
                          <div
                            className="max-w-xs break-words font-medium max-sm:max-w-none"
                            title={item.memo}
                          >
                            {item.memo}
                          </div>
                          {item.matchedExisting && (
                            <div className="text-xs text-warning">
                              {t("ofx.matchedHint", {
                                desc: item.matchedExisting.description,
                                date: date(item.matchedExisting.occurredOn),
                              })}
                            </div>
                          )}
                        </td>
                        <td
                          className={`whitespace-nowrap px-2 py-2 text-right font-semibold max-sm:order-2 max-sm:p-0 ${
                            item.amountCents >= 0 ? "text-positive" : "text-danger"
                          }`}
                        >
                          {money(item.amountCents)}
                        </td>
                        <td className="space-y-1 px-2 py-2 max-sm:order-5 max-sm:col-span-2 max-sm:p-0">
                          <label className="block">
                            <span className="sr-only">
                              {t("ofx.row.typeLabel", { memo: item.memo })}
                            </span>
                            <select
                              value={typeOf(item)}
                              disabled={committing}
                              onChange={(e) =>
                                setTypes((prev) => ({
                                  ...prev,
                                  [item.fitId]: e.target.value as TxType,
                                }))
                              }
                              className={`${controlClass} max-sm:w-full`}
                            >
                              <option value="RealExpense">{t("txType.RealExpense")}</option>
                              <option value="Income">{t("txType.Income")}</option>
                              <option value="Transfer">{t("txType.Transfer")}</option>
                            </select>
                          </label>
                          {typeOf(item) === "Transfer" && (
                            <label className="block">
                              <span className="sr-only">
                                {t("ofx.row.counterpartyLabel", { memo: item.memo })}
                              </span>
                              <select
                                value={counterpartyOf(item)}
                                disabled={committing}
                                onChange={(e) =>
                                  setCounterparties((prev) => ({
                                    ...prev,
                                    [item.fitId]: e.target.value,
                                  }))
                                }
                                className={`${controlClass} max-sm:w-full`}
                              >
                                <option value="">{t("ofx.counterpartyNone")}</option>
                                {accounts
                                  .filter((a) => a.id !== preview.accountId)
                                  .map((a) => (
                                    <option key={a.id} value={a.id}>
                                      {a.name}
                                    </option>
                                  ))}
                              </select>
                            </label>
                          )}
                        </td>
                        <td className="px-2 py-2 max-sm:order-4 max-sm:p-0 max-sm:text-right">
                          <span
                            className={`inline-block whitespace-nowrap rounded-lg px-2 py-0.5 text-xs font-medium ${statusClass[item.duplicateStatus]}`}
                          >
                            {t(`ofx.status.${item.duplicateStatus}`)}
                          </span>
                        </td>
                        <td className="px-2 py-2 max-sm:order-6 max-sm:col-span-2 max-sm:p-0">
                          <label className="block">
                            <span className="sr-only">
                              {t("ofx.row.actionLabel", { memo: item.memo })}
                            </span>
                            <select
                              value={decisionOf(item)}
                              disabled={committing}
                              onChange={(e) =>
                                setDecisions((prev) => ({
                                  ...prev,
                                  [item.fitId]: e.target.value as Decision,
                                }))
                              }
                              className={`${controlClass} max-sm:w-full`}
                            >
                              <option value="import">{t("ofx.decision.import")}</option>
                              <option value="skip">{t("ofx.decision.skip")}</option>
                              {item.matchedExisting && (
                                <option value="replace">{t("ofx.decision.replace")}</option>
                              )}
                              {item.duplicateStatus !== "new" && (
                                <option value="keep_distinct">
                                  {t("ofx.decision.keep_distinct")}
                                </option>
                              )}
                            </select>
                          </label>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {preview && preview.items.length > 0 && (
        <div className="sticky bottom-0 flex items-center justify-end gap-2 border-t border-line bg-surface px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={committing}
            className="rounded-lg border border-line px-3 py-1.5 text-xs hover:bg-elevated disabled:opacity-50"
          >
            {t("manage.cancelBtn")}
          </button>
          <button
            type="button"
            disabled={busy || importCount === 0}
            onClick={() => void handleCommit()}
            className="rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            {committing ? t("ofx.committing") : tc("ofx.commitBtn", importCount)}
          </button>
        </div>
      )}
    </Dialog>
  );
}
