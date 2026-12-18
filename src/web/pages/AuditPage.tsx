import { DataTable, type DataTableFeatures } from "@/components/organisms/data-table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/i18n";
import { type AuditEventView, api } from "@/lib/api";
import type { ColumnDef } from "@tanstack/react-table";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { FilterSelect } from "../components/molecules/FilterSelect";

type Outcome = "ok" | "error";

export function AuditPage() {
  const { t, timestamp } = useI18n();
  const id = useId();
  const [events, setEvents] = useState<AuditEventView[]>([]);
  const [actor, setActor] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await api.getAuditEvents({
        actor: actor ?? undefined,
        outcome: outcome ?? undefined,
        limit: 30,
      });
      setEvents(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("records.requestFailed"));
    }
  }, [actor, outcome, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const columns = useMemo<ColumnDef<DataTableFeatures, AuditEventView>[]>(
    () => [
      {
        id: "action",
        header: t("audit.col.action"),
        cell: ({ row }) => {
          const event = row.original;
          const details = event.errorMessage ?? event.detailsJson ?? event.entityId ?? "";
          return (
            <div className="flex min-w-0 max-w-xl flex-col gap-0.5 whitespace-normal">
              <span className="font-medium [overflow-wrap:anywhere]">{event.action}</span>
              <span className="text-muted-foreground text-xs tabular-nums">
                {timestamp(event.createdAt)} · <span className="font-mono">{event.actor}</span>
              </span>
              {details && (
                <span
                  className="line-clamp-2 text-muted-foreground text-xs [overflow-wrap:anywhere]"
                  title={details}
                >
                  {details}
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "outcome",
        header: () => <div className="text-right">{t("audit.col.outcome")}</div>,
        cell: ({ row }) => (
          <div className="flex justify-end">
            <Badge variant={row.original.outcome === "error" ? "destructive" : "secondary"}>
              {row.original.outcome === "error" ? t("audit.outcomeError") : t("audit.outcomeOk")}
            </Badge>
          </div>
        ),
      },
    ],
    [t, timestamp],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t("nav.audit")}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-4 sm:max-w-xl sm:grid-cols-2">
          <FilterSelect
            id={`${id}-actor`}
            label={t("audit.col.actor")}
            value={actor}
            onChange={setActor}
            items={[
              { value: null, label: t("audit.filterActorAll") },
              { value: "user", label: t("audit.filterActorUser") },
              { value: "ai", label: t("audit.filterActorAi") },
              { value: "system", label: t("audit.filterActorSystem") },
            ]}
          />
          <FilterSelect<Outcome>
            id={`${id}-outcome`}
            label={t("audit.col.outcome")}
            value={outcome}
            onChange={setOutcome}
            items={[
              { value: null, label: t("audit.filterOutcomeAll") },
              { value: "ok", label: t("audit.outcomeOk") },
              { value: "error", label: t("audit.outcomeError") },
            ]}
          />
        </div>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <DataTable
          columns={columns}
          data={events}
          getRowId={(row) => String(row.id)}
          empty={
            <p className="px-3 py-6 text-center text-muted-foreground text-sm">
              {t("audit.empty")}
            </p>
          }
        />
      </CardContent>
    </Card>
  );
}
