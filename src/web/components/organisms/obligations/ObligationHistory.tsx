import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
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
import { type ObligationHistoryView, type ObligationView, api } from "@/lib/api";
import { useEffect, useId, useMemo, useState } from "react";
import { ObligationTable, type ObligationTableProps } from "./ObligationTable";

const PAGE_SIZE = 10;
const ALL = "all";
const PAST = "past";
const STATUSES: ObligationView["status"][] = [
  "Upcoming",
  "Due",
  "GracePeriod",
  "Overdue",
  "PaidUnverified",
  "PaidWithProof",
  "Reconciled",
];

type HistoryTableProps = Omit<ObligationTableProps, "items" | "showCycle" | "footer">;

export function ObligationHistory({
  reloadKey,
  currentPayCycleId,
  ...tableProps
}: HistoryTableProps & { reloadKey: number; currentPayCycleId: string }) {
  const { t } = useI18n();
  const id = useId();
  const [cycle, setCycle] = useState(PAST);
  const [status, setStatus] = useState(ALL);
  const [offset, setOffset] = useState(0);
  const [history, setHistory] = useState<ObligationHistoryView | null>(null);
  const [knownCycles, setKnownCycles] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const request = useMemo(
    () => ({
      reloadKey,
      filters: {
        payCycleId: cycle === ALL || cycle === PAST ? undefined : cycle,
        beforePayCycleId: cycle === PAST ? currentPayCycleId : undefined,
        status: status === ALL ? undefined : (status as ObligationView["status"]),
        limit: PAGE_SIZE,
        offset,
      },
    }),
    [reloadKey, cycle, status, offset, currentPayCycleId],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getObligationHistory(request.filters)
      .then((result) => {
        if (cancelled) return;
        setHistory(result);
        setError(null);
        setKnownCycles((previous) =>
          [...new Set([...previous, ...result.items.map((item) => item.payCycleId)])]
            .sort()
            .reverse(),
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : t("obligations.historyLoadFailed"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [request, t]);

  const cycleItems = [
    { value: PAST, label: t("obligations.historyPastCycles") },
    { value: ALL, label: t("obligations.historyAllCycles") },
    ...knownCycles.map((value) => ({ value, label: value })),
  ];
  const statusItems = [
    { value: ALL, label: t("obligations.historyAllStatuses") },
    ...STATUSES.map((value) => ({ value, label: t(`obligations.historyStatus.${value}`) })),
  ];
  const items = history?.items ?? [];
  const total = history?.totalCount ?? 0;

  const footer = (
    <div className="flex flex-wrap items-center gap-2">
      {loading && <Spinner aria-hidden="true" />}
      <span className="tabular-nums">
        {t("obligations.historyRange", {
          from: offset + 1,
          to: offset + items.length,
          total,
        })}
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={offset === 0}
        onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
      >
        {t("obligations.historyPrevious")}
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={offset + PAGE_SIZE >= total}
        onClick={() => setOffset(offset + PAGE_SIZE)}
      >
        {t("obligations.historyNext")}
      </Button>
    </div>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t("obligations.historyTitle")}</h2>
        </CardTitle>
        <CardDescription>{t("obligations.historyNote")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <HistoryFilter
            id={`${id}-cycle`}
            label={t("obligations.historyCycle")}
            value={cycle}
            items={cycleItems}
            onChange={(value) => {
              setCycle(value);
              setOffset(0);
            }}
          />
          <HistoryFilter
            id={`${id}-status`}
            label={t("obligations.historyStatus")}
            value={status}
            items={statusItems}
            onChange={(value) => {
              setStatus(value);
              setOffset(0);
            }}
          />
        </div>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {history && items.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("obligations.historyEmpty")}</p>
        ) : (
          <ObligationTable items={items} showCycle footer={footer} {...tableProps} />
        )}
      </CardContent>
    </Card>
  );
}

function HistoryFilter({
  id,
  label,
  value,
  items,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  items: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select items={items} value={value} onValueChange={(next) => next && onChange(next)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}
