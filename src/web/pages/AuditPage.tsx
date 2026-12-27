import { CellDetail, PrimaryCell } from "@/components/molecules/PrimaryCell";
import { DataTable, type DataTableFeatures } from "@/components/organisms/data-table";
import { ScreenTemplate } from "@/components/templates/ScreenTemplate";
import { Badge } from "@/components/ui/badge";
import { useResource } from "@/hooks/use-resource";
import { useI18n } from "@/i18n";
import { type AuditEventView, api } from "@/lib/api";
import type { ColumnDef } from "@tanstack/react-table";
import { useCallback, useId, useMemo, useState } from "react";
import { FilterSelect } from "../components/molecules/FilterSelect";

type Outcome = "ok" | "error";

export function AuditPage() {
  const { t, timestamp } = useI18n();
  const id = useId();
  const [actor, setActor] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const fetchEvents = useCallback(
    async () =>
      (
        await api.getAuditEvents({
          actor: actor ?? undefined,
          outcome: outcome ?? undefined,
          limit: 30,
        })
      ).items,
    [actor, outcome],
  );
  const { data: events, error } = useResource(fetchEvents, t("records.requestFailed"));

  const columns = useMemo<ColumnDef<DataTableFeatures, AuditEventView>[]>(
    () => [
      {
        id: "action",
        header: t("audit.col.action"),
        cell: ({ row }) => {
          const event = row.original;
          const details = event.errorMessage ?? event.detailsJson ?? event.entityId ?? "";
          return (
            <PrimaryCell title={event.action}>
              <CellDetail className="md:hidden">
                <span>{timestamp(event.createdAt)}</span>
                <span className="font-mono">{event.actor}</span>
              </CellDetail>
              {details && (
                <span
                  className="line-clamp-2 text-muted-foreground text-xs [overflow-wrap:anywhere]"
                  title={details}
                >
                  {details}
                </span>
              )}
            </PrimaryCell>
          );
        },
      },
      {
        id: "time",
        header: t("audit.col.time"),
        meta: { className: "hidden md:table-cell" },
        cell: ({ row }) => (
          <span className="tabular-nums">{timestamp(row.original.createdAt)}</span>
        ),
      },
      {
        id: "actor",
        header: t("audit.col.actor"),
        meta: { className: "hidden md:table-cell" },
        cell: ({ row }) => <span className="font-mono">{row.original.actor}</span>,
      },
      {
        id: "outcome",
        header: t("audit.col.outcome"),
        meta: { align: "end" },
        cell: ({ row }) =>
          row.original.outcome === "error" ? (
            <Badge variant="destructive">{t("audit.outcomeError")}</Badge>
          ) : (
            <span className="text-muted-foreground">{t("audit.outcomeOk")}</span>
          ),
      },
    ],
    [t, timestamp],
  );

  return (
    <ScreenTemplate title={t("nav.audit")} error={error}>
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
      <DataTable
        columns={columns}
        data={events ?? []}
        getRowId={(row) => String(row.id)}
        empty={
          <p className="px-3 py-6 text-center text-muted-foreground text-sm">{t("audit.empty")}</p>
        }
      />
    </ScreenTemplate>
  );
}
