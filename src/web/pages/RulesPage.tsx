import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { CellDetail, PrimaryCell } from "@/components/molecules/PrimaryCell";
import { RowActions } from "@/components/molecules/RowActions";
import { DataTable, type DataTableFeatures } from "@/components/organisms/data-table";
import { ScreenTemplate } from "@/components/templates/ScreenTemplate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useResource } from "@/hooks/use-resource";
import type { ColumnDef } from "@tanstack/react-table";
import { PiggyBank, Plus } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { RuleDialog } from "../components/organisms/rules/RuleDialog";
import { useMonthNames } from "../components/organisms/rules/monthNames";
import { useI18n } from "../i18n";
import { type CarryoverRuleView, api } from "../lib/api";

async function fetchRules() {
  return (await api.getRules()).carryoverRules;
}

export function RulesPage({ onMutated }: { onMutated: () => Promise<void> }) {
  const { t, money } = useI18n();
  const monthNames = useMonthNames();
  const { data: rules, error, reload } = useResource(fetchRules, t("records.requestFailed"));
  const [dialogRule, setDialogRule] = useState<{ rule: CarryoverRuleView | null } | null>(null);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [ruleToDelete, setRuleToDelete] = useState<CarryoverRuleView | null>(null);

  const describeError = useCallback(
    (err: unknown) => (err instanceof Error ? err.message : t("records.requestFailed")),
    [t],
  );

  const handleToggle = useCallback(
    async (rule: CarryoverRuleView) => {
      setBusyRuleId(rule.id);
      try {
        await api.updateCarryoverRule(rule.id, { isActive: !rule.isActive });
        await Promise.all([reload(), onMutated()]);
      } catch (err) {
        toast.add({ title: describeError(err), type: "error" });
      } finally {
        setBusyRuleId(null);
      }
    },
    [describeError, reload, onMutated],
  );

  async function confirmDelete() {
    if (!ruleToDelete) return;
    const rule = ruleToDelete;
    setRuleToDelete(null);
    setBusyRuleId(rule.id);
    try {
      await api.deleteCarryoverRule(rule.id);
      await Promise.all([reload(), onMutated()]);
    } catch (err) {
      toast.add({ title: describeError(err), type: "error" });
    } finally {
      setBusyRuleId(null);
    }
  }

  const columns = useMemo<ColumnDef<DataTableFeatures, CarryoverRuleView>[]>(() => {
    return [
      {
        id: "name",
        header: () => t("rules.col.name"),
        cell: ({ row }) => {
          const rule = row.original;
          return (
            <PrimaryCell
              title={rule.name}
              badges={
                <Badge variant={rule.isActive ? "secondary" : "outline"} className="sm:hidden">
                  {rule.isActive ? t("rules.activeBadge") : t("rules.inactiveBadge")}
                </Badge>
              }
            >
              <CellDetail>
                <span>
                  {monthNames[rule.targetMonth - 1]} {rule.targetHalf}
                </span>
              </CellDetail>
              <CellDetail className="md:hidden">
                <span>
                  {t("rules.col.reserve")}: {money(rule.expectedNextCycleReserveCents)}
                </span>
                <span>
                  {t("rules.col.release")}: {t("rules.dayValue", { day: rule.releaseDay })}
                </span>
              </CellDetail>
            </PrimaryCell>
          );
        },
      },
      {
        id: "net",
        header: () => t("rules.col.net"),
        meta: { align: "end" },
        cell: ({ row }) => money(row.original.expectedCurrentCycleNetCents),
      },
      {
        id: "reserve",
        header: () => t("rules.col.reserve"),
        meta: { align: "end", className: "hidden md:table-cell" },
        cell: ({ row }) => money(row.original.expectedNextCycleReserveCents),
      },
      {
        id: "release",
        meta: { className: "hidden md:table-cell" },
        header: () => t("rules.col.release"),
        cell: ({ row }) => (
          <span className="tabular-nums">
            {t("rules.dayValue", { day: row.original.releaseDay })}
          </span>
        ),
      },
      {
        id: "status",
        meta: { className: "hidden sm:table-cell" },
        header: () => t("rules.col.status"),
        cell: ({ row }) => (
          <Badge variant={row.original.isActive ? "secondary" : "outline"}>
            {row.original.isActive ? t("rules.activeBadge") : t("rules.inactiveBadge")}
          </Badge>
        ),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">{t("rules.col.actions")}</span>,
        cell: ({ row }) => {
          const rule = row.original;
          return (
            <RowActions
              label={`${t("rules.col.actions")}: ${rule.name}`}
              disabled={busyRuleId === rule.id}
              groups={[
                [
                  { label: t("rules.editBtn"), onSelect: () => setDialogRule({ rule }) },
                  {
                    label: rule.isActive ? t("rules.deactivateBtn") : t("rules.activateBtn"),
                    onSelect: () => void handleToggle(rule),
                  },
                ],
                [
                  {
                    label: t("rules.deleteBtn"),
                    destructive: true,
                    onSelect: () => setRuleToDelete(rule),
                  },
                ],
              ]}
            />
          );
        },
      },
    ];
  }, [busyRuleId, handleToggle, money, monthNames, t]);

  const newRuleButton = (
    <Button onClick={() => setDialogRule({ rule: null })}>
      <Plus data-icon="inline-start" aria-hidden="true" />
      {t("rules.addBtn")}
    </Button>
  );

  return (
    <>
      <ScreenTemplate
        title={t("rules.title")}
        actions={newRuleButton}
        error={error}
        loading={rules === null}
        empty={
          rules?.length === 0
            ? { icon: PiggyBank, description: t("rules.empty"), action: newRuleButton }
            : null
        }
      >
        <DataTable
          columns={columns}
          data={rules ?? []}
          getRowId={(row) => row.id}
          empty={null}
          pageSize={20}
        />
      </ScreenTemplate>

      <RuleDialog
        open={dialogRule !== null}
        rule={dialogRule?.rule ?? null}
        onClose={() => setDialogRule(null)}
        onSaved={async () => {
          setDialogRule(null);
          await Promise.all([reload(), onMutated()]);
          toast.add({ title: t("rules.savedNotice"), type: "success" });
        }}
      />

      <ConfirmDialog
        open={ruleToDelete !== null}
        title={t("rules.deleteTitle")}
        description={t("rules.deleteBody", { name: ruleToDelete?.name ?? "" })}
        confirmLabel={t("rules.deleteBtn")}
        onConfirm={() => void confirmDelete()}
        onClose={() => setRuleToDelete(null)}
      />
    </>
  );
}
