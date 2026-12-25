import { DataTable, type DataTableFeatures } from "@/components/organisms/data-table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n";
import {
  type AccountView,
  type OfxPreviewItemView,
  type OfxPreviewResponseView,
  api,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import type { ColumnDef } from "@tanstack/react-table";
import { type ReactNode, useId, useMemo, useState } from "react";
import { useAccountCreation } from "./accounts/useAccountCreation";

type Decision = "import" | "skip" | "replace" | "keep_distinct";
type TxType = "Income" | "RealExpense" | "Transfer";

const TX_TYPES: TxType[] = ["RealExpense", "Income", "Transfer"];

const STATUS_CLASS: Record<OfxPreviewItemView["duplicateStatus"], string> = {
  new: "bg-positive/10 text-positive",
  exact_fitid: "bg-muted text-muted-foreground",
  potential_duplicate: "bg-warning/10 text-warning",
};

interface PreviewRow {
  item: OfxPreviewItemView;
  decision: Decision;
  type: TxType;
  counterpartyId: string;
}

interface ChoiceOption {
  value: string;
  label: string;
}

function ChoiceSelect({
  id,
  label,
  value,
  options,
  placeholder,
  disabled,
  onChange,
  footer,
}: {
  id?: string;
  label: string;
  value: string | null;
  options: ChoiceOption[];
  placeholder?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  footer?: ReactNode;
}) {
  return (
    <Select
      items={options}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <SelectTrigger id={id} size="sm" aria-label={label} className="w-full min-w-36">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
        {footer}
      </SelectContent>
    </Select>
  );
}

export function OfxImportModal({
  accounts,
  onClose,
  onImported,
}: {
  accounts: AccountView[];
  onClose: () => void;
  onImported: (notice: string) => Promise<void>;
}) {
  const { t, tc, money, date, secret } = useI18n();
  const id = useId();
  const [accountId, setAccountId] = useState(
    accounts.find((a) => a.type === "Checking")?.id ?? accounts[0]?.id ?? "",
  );
  const [preview, setPreview] = useState<OfxPreviewResponseView | null>(null);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [types, setTypes] = useState<Record<string, TxType>>({});
  const [counterparties, setCounterparties] = useState<Record<string, string>>({});
  const [reading, setReading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [open, setOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statementFile, setStatementFile] = useState<File | null>(null);

  const busy = reading || committing;
  const accountCreation = useAccountCreation();
  const { onValueChange: withAccountCreation, option: createAccountOption } = accountCreation;
  const previewAccountId = preview?.accountId ?? "";

  const rows = useMemo<PreviewRow[]>(
    () =>
      (preview?.items ?? []).map((item) => ({
        item,
        decision: decisions[item.fitId] ?? item.defaultDecision,
        type: types[item.fitId] ?? item.suggestedType,
        counterpartyId: counterparties[item.fitId] ?? item.suggestedCounterpartyAccountId ?? "",
      })),
    [preview, decisions, types, counterparties],
  );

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
        items: rows.map(({ item, decision, type, counterpartyId }) => ({
          fitId: item.fitId,
          postedOn: item.postedOn,
          amountCents: item.amountCents,
          type,
          category: item.suggestedCategory,
          description: item.memo,
          counterpartyAccountId: type === "Transfer" ? counterpartyId || null : null,
          decision,
          replaceTransactionId: decision === "replace" ? (item.matchedExisting?.id ?? null) : null,
        })),
      });
      await onImported(
        t("ofx.resultNotice", {
          imported: res.importedCount,
          replaced: res.replacedCount,
          skipped: res.skippedCount,
        }),
      );
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("ofx.commitError"));
    } finally {
      setCommitting(false);
    }
  }

  const columns = useMemo<ColumnDef<DataTableFeatures, PreviewRow>[]>(() => {
    const accountOptions: ChoiceOption[] = accounts
      .filter((account) => account.id !== previewAccountId)
      .map((account) => ({ value: account.id, label: account.name }));
    const typeOptions: ChoiceOption[] = TX_TYPES.map((value) => ({
      value,
      label: t(`txType.${value}`),
    }));
    const decisionOptions = ({ item }: PreviewRow): ChoiceOption[] => {
      const options: ChoiceOption[] = [
        { value: "import", label: t("ofx.decision.import") },
        { value: "skip", label: t("ofx.decision.skip") },
      ];
      if (item.matchedExisting) {
        options.push({ value: "replace", label: t("ofx.decision.replace") });
      }
      if (item.duplicateStatus !== "new") {
        options.push({ value: "keep_distinct", label: t("ofx.decision.keep_distinct") });
      }
      return options;
    };
    const statusBadge = (row: PreviewRow, className?: string) => (
      <Badge variant="secondary" className={cn(STATUS_CLASS[row.item.duplicateStatus], className)}>
        {t(`ofx.status.${row.item.duplicateStatus}`)}
      </Badge>
    );

    return [
      {
        id: "date",
        header: t("ofx.col.date"),
        meta: { className: "hidden tabular-nums text-muted-foreground sm:table-cell" },
        cell: ({ row }) => date(row.original.item.postedOn),
      },
      {
        id: "description",
        header: t("ofx.col.description"),
        meta: { className: "min-w-40 whitespace-normal [overflow-wrap:anywhere]" },
        cell: ({ row }) => {
          const { item } = row.original;
          return (
            <div className="flex flex-col gap-1">
              <span className="font-medium">{secret(item.memo)}</span>
              <span className="flex flex-wrap items-center gap-2 text-muted-foreground tabular-nums sm:hidden">
                {date(item.postedOn)}
                {statusBadge(row.original)}
              </span>
              {item.matchedExisting && (
                <span className="text-warning text-xs">
                  {t("ofx.matchedHint", {
                    desc: item.matchedExisting.description,
                    date: date(item.matchedExisting.occurredOn),
                  })}
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "amount",
        header: t("ofx.col.amount"),
        meta: { className: "text-right tabular-nums" },
        cell: ({ row }) => {
          const { amountCents } = row.original.item;
          return (
            <span
              className={cn("font-semibold", amountCents >= 0 ? "text-positive" : "text-danger")}
            >
              {money(amountCents)}
            </span>
          );
        },
      },
      {
        id: "status",
        header: t("ofx.col.status"),
        meta: { className: "hidden sm:table-cell" },
        cell: ({ row }) => statusBadge(row.original),
      },
      {
        id: "controls",
        header: `${t("ofx.col.type")} / ${t("ofx.col.action")}`,
        cell: ({ row }) => {
          const current = row.original;
          const { fitId, memo } = current.item;
          return (
            <div className="flex flex-col gap-1.5">
              <ChoiceSelect
                label={t("ofx.row.typeLabel", { memo })}
                value={current.type}
                options={typeOptions}
                placeholder={t("records.ofx.typePlaceholder")}
                disabled={committing}
                onChange={(next) => setTypes((prev) => ({ ...prev, [fitId]: next as TxType }))}
              />
              {current.type === "Transfer" && (
                <ChoiceSelect
                  label={t("ofx.row.counterpartyLabel", { memo })}
                  value={current.counterpartyId || null}
                  options={accountOptions}
                  placeholder={t("records.ofx.counterpartyPlaceholder")}
                  disabled={committing}
                  onChange={withAccountCreation((next) =>
                    setCounterparties((prev) => ({ ...prev, [fitId]: next ?? "" })),
                  )}
                  footer={createAccountOption}
                />
              )}
              <ChoiceSelect
                label={t("ofx.row.actionLabel", { memo })}
                value={current.decision}
                options={decisionOptions(current)}
                placeholder={t("records.ofx.actionPlaceholder")}
                disabled={committing}
                onChange={(next) =>
                  setDecisions((prev) => ({ ...prev, [fitId]: next as Decision }))
                }
              />
            </div>
          );
        },
      },
    ];
  }, [
    accounts,
    previewAccountId,
    committing,
    t,
    money,
    date,
    secret,
    withAccountCreation,
    createAccountOption,
  ]);

  const importCount = rows.filter((row) => row.decision !== "skip").length;
  const accountOptions = accounts.map((account) => ({ value: account.id, label: account.name }));

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && !committing && setOpen(false)}
      onOpenChangeComplete={(next) => !next && onClose()}
    >
      <DialogContent
        closeLabel={t("common.close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-4xl"
      >
        <DialogHeader>
          <DialogTitle>{t("ofx.title")}</DialogTitle>
        </DialogHeader>

        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={`${id}-account`}>{t("ofx.accountLabel")}</FieldLabel>
              <ChoiceSelect
                id={`${id}-account`}
                label={t("ofx.accountLabel")}
                value={accountId}
                options={accountOptions}
                placeholder={t("records.ofx.accountPlaceholder")}
                disabled={busy}
                onChange={withAccountCreation((next) => {
                  if (!next) return;
                  setAccountId(next);
                  if (statementFile) void previewStatement(statementFile, next);
                })}
                footer={createAccountOption}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-file`}>{t("ofx.fileLabel")}</FieldLabel>
              <Input
                id={`${id}-file`}
                type="file"
                accept=".ofx,.qfx"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void previewStatement(file, accountId);
                }}
              />
            </Field>
          </div>
        </FieldGroup>

        {reading && (
          <output className="flex items-center gap-2 text-muted-foreground text-sm">
            <Spinner />
            {t("ofx.reading")}
          </output>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {preview && (
          <>
            <p className="text-muted-foreground text-sm tabular-nums">
              {t("ofx.bankMeta", {
                bank: preview.bankId ?? "-",
                account: preview.bankAccountId ?? "-",
                balance:
                  preview.ledgerBalanceCents !== null ? money(preview.ledgerBalanceCents) : "-",
              })}
            </p>
            <DataTable
              columns={columns}
              data={rows}
              getRowId={(row) => row.item.fitId}
              empty={
                <Empty>
                  <EmptyHeader>
                    <EmptyDescription>{t("ofx.empty")}</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              }
            />
          </>
        )}

        {preview && preview.items.length > 0 && (
          <DialogFooter>
            <DialogClose render={<Button variant="outline" disabled={committing} />}>
              {t("records.cancel")}
            </DialogClose>
            <Button
              type="button"
              disabled={busy || importCount === 0}
              onClick={() => void handleCommit()}
            >
              {committing && <Spinner data-icon="inline-start" />}
              {committing ? t("ofx.committing") : tc("ofx.commitBtn", importCount)}
            </Button>
          </DialogFooter>
        )}
        {accountCreation.dialog}
      </DialogContent>
    </Dialog>
  );
}
