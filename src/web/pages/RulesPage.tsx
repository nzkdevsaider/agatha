import { DataTable, type DataTableFeatures } from "@/components/organisms/data-table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import type { ColumnDef } from "@tanstack/react-table";
import { EllipsisVertical, PiggyBank, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RuleDialog } from "../components/organisms/rules/RuleDialog";
import { useMonthNames } from "../components/organisms/rules/monthNames";
import { useI18n } from "../i18n";
import { type CarryoverRuleView, api } from "../lib/api";

export function RulesPage({ onMutated }: { onMutated: () => Promise<void> }) {
  const { t, money } = useI18n();
  const monthNames = useMonthNames();
  const [rules, setRules] = useState<CarryoverRuleView[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialogRule, setDialogRule] = useState<{ rule: CarryoverRuleView | null } | null>(null);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [ruleToDelete, setRuleToDelete] = useState<CarryoverRuleView | null>(null);

  const describeError = useCallback(
    (err: unknown) => (err instanceof Error ? err.message : t("records.requestFailed")),
    [t],
  );

  const loadRules = useCallback(async () => {
    try {
      const res = await api.getRules();
      setRules(res.carryoverRules);
      setLoadError(null);
    } catch (err) {
      setLoadError(describeError(err));
    }
  }, [describeError]);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  const handleToggle = useCallback(
    async (rule: CarryoverRuleView) => {
      setBusyRuleId(rule.id);
      try {
        await api.updateCarryoverRule(rule.id, { isActive: !rule.isActive });
        await Promise.all([loadRules(), onMutated()]);
      } catch (err) {
        toast.add({ title: describeError(err), type: "error" });
      } finally {
        setBusyRuleId(null);
      }
    },
    [describeError, loadRules, onMutated],
  );

  async function confirmDelete() {
    if (!ruleToDelete) return;
    const rule = ruleToDelete;
    setRuleToDelete(null);
    setBusyRuleId(rule.id);
    try {
      await api.deleteCarryoverRule(rule.id);
      await Promise.all([loadRules(), onMutated()]);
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
            <div className="flex min-w-0 max-w-64 flex-col gap-0.5 whitespace-normal">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span className="font-medium [overflow-wrap:anywhere]">{rule.name}</span>
                <Badge variant={rule.isActive ? "secondary" : "outline"} className="sm:hidden">
                  {rule.isActive ? t("rules.activeBadge") : t("rules.inactiveBadge")}
                </Badge>
              </div>
              <span className="text-muted-foreground text-xs">
                {monthNames[rule.targetMonth - 1]} {rule.targetHalf}
              </span>
              <span className="text-muted-foreground text-xs tabular-nums md:hidden">
                {t("rules.col.reserve")}: {money(rule.expectedNextCycleReserveCents)} ·{" "}
                {t("rules.col.release")}: {t("rules.dayValue", { day: rule.releaseDay })}
              </span>
            </div>
          );
        },
      },
      {
        id: "net",
        header: () => <div className="text-right">{t("rules.col.net")}</div>,
        cell: ({ row }) => (
          <div className="text-right tabular-nums">
            {money(row.original.expectedCurrentCycleNetCents)}
          </div>
        ),
      },
      {
        id: "reserve",
        meta: { className: "hidden md:table-cell" },
        header: () => <div className="text-right">{t("rules.col.reserve")}</div>,
        cell: ({ row }) => (
          <div className="text-right tabular-nums">
            {money(row.original.expectedNextCycleReserveCents)}
          </div>
        ),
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
            <div className="flex justify-end">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={busyRuleId === rule.id}
                      aria-label={`${t("rules.col.actions")}: ${rule.name}`}
                    />
                  }
                >
                  <EllipsisVertical aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => setDialogRule({ rule })}>
                      {t("rules.editBtn")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => void handleToggle(rule)}>
                      {rule.isActive ? t("rules.deactivateBtn") : t("rules.activateBtn")}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuItem variant="destructive" onClick={() => setRuleToDelete(rule)}>
                      {t("rules.deleteBtn")}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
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
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t("rules.title")}</h2>
        </CardTitle>
        {rules !== null && rules.length > 0 && <CardAction>{newRuleButton}</CardAction>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {loadError && (
          <Alert variant="destructive">
            <AlertDescription>{loadError}</AlertDescription>
          </Alert>
        )}

        {rules === null && !loadError && <Skeleton className="h-48 rounded-lg" />}

        {rules !== null &&
          (rules.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <PiggyBank aria-hidden="true" />
                </EmptyMedia>
                <EmptyDescription>{t("rules.empty")}</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>{newRuleButton}</EmptyContent>
            </Empty>
          ) : (
            <DataTable
              columns={columns}
              data={rules}
              getRowId={(row) => row.id}
              empty={null}
              pageSize={20}
            />
          ))}
      </CardContent>

      <RuleDialog
        open={dialogRule !== null}
        rule={dialogRule?.rule ?? null}
        onClose={() => setDialogRule(null)}
        onSaved={async () => {
          setDialogRule(null);
          await Promise.all([loadRules(), onMutated()]);
          toast.add({ title: t("rules.savedNotice"), type: "success" });
        }}
      />

      <AlertDialog
        open={ruleToDelete !== null}
        onOpenChange={(open) => !open && setRuleToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("rules.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription className="[overflow-wrap:anywhere]">
              {t("rules.deleteBody", { name: ruleToDelete?.name ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("records.cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void confirmDelete()}>
              {t("rules.deleteBtn")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
