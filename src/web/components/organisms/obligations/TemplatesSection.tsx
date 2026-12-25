import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { CellDetail, PrimaryCell } from "@/components/molecules/PrimaryCell";
import { RowActions } from "@/components/molecules/RowActions";
import {
  DataTable,
  type DataTableFeatures,
  SortableHeader,
} from "@/components/organisms/data-table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useResource } from "@/hooks/use-resource";
import { useI18n } from "@/i18n";
import {
  type AccountView,
  type CardView,
  type ObligationTypeView,
  type TemplateView,
  api,
} from "@/lib/api";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { SubscriptionDialog } from "../subscriptions/SubscriptionDialog";
import { ChangeTypeDialog } from "./ChangeTypeDialog";
import { type ObligationKind, ObligationKindDialog } from "./ObligationKindDialog";
import { TemplateDialog, type TemplateTarget } from "./TemplateDialog";
import { localizeTypeName } from "./form";

interface TemplatesSectionProps {
  accounts: AccountView[];
  onMutated: () => Promise<void>;
}

async function fetchTemplates() {
  const [types, templates, cards] = await Promise.all([
    api.getObligationTypes(),
    api.getTemplates(),
    api.getCards(),
  ]);
  return { types: types.items, templates: templates.items, cards: cards.items };
}

export function TemplatesSection({ accounts, onMutated }: TemplatesSectionProps) {
  const { t, tc, money, secret } = useI18n();
  const {
    data,
    error: loadError,
    reload,
  } = useResource(fetchTemplates, t("obligations.loadFailed"));
  const templates = data?.templates ?? [];
  const obligationTypes = useMemo(() => data?.types ?? [], [data]);
  const cards = data?.cards ?? [];
  const [target, setTarget] = useState<TemplateTarget | null>(null);
  const [deactivating, setDeactivating] = useState<TemplateView | null>(null);
  const [choosingKind, setChoosingKind] = useState(false);
  const [creatingSubscription, setCreatingSubscription] = useState(false);
  const [changingType, setChangingType] = useState<TemplateView | null>(null);

  const setActive = useCallback(
    async (template: TemplateView, isActive: boolean) => {
      try {
        await api.updateTemplate(template.id, { isActive });
        await Promise.all([reload(), onMutated()]);
        toast.add({ title: t("obligations.saved"), type: "success" });
      } catch (err) {
        toast.add({
          title: err instanceof Error ? err.message : t("obligations.saveFailed"),
          type: "error",
        });
      }
    },
    [reload, onMutated, t],
  );

  const visible = [...templates].sort((a, b) => Number(b.isActive) - Number(a.isActive));

  function pickKind(kind: ObligationKind) {
    setChoosingKind(false);
    if (kind === "subscriptions") {
      setCreatingSubscription(true);
      return;
    }
    const type = obligationTypes.find((item) => item.slug === kind);
    if (type) setTarget({ createWithType: type.id });
  }

  const columns = useMemo<ColumnDef<DataTableFeatures, TemplateView>[]>(() => {
    const typeName = (template: TemplateView) => {
      const type = obligationTypes.find((item) => item.id === template.obligationTypeId);
      return type ? localizeTypeName(t, type.slug, type.name) : null;
    };
    const schedule = ({ dueDay, maxGraceDays }: TemplateView) => {
      const day = t("obligations.dueDay", { day: dueDay });
      return maxGraceDays > 0 ? `${day}, ${tc("obligations.graceDays", maxGraceDays)}` : day;
    };
    return [
      {
        id: "name",
        accessorFn: (row) => row.name,
        header: ({ column }) => (
          <SortableHeader column={column} label={t("obligations.col.obligation")} />
        ),
        cell: ({ row }) => {
          const template = row.original;
          return (
            <PrimaryCell
              title={secret(template.name)}
              badges={
                !template.isActive && <Badge variant="outline">{t("obligations.inactive")}</Badge>
              }
            >
              <CellDetail>
                <span>{typeName(template)}</span>
              </CellDetail>
              <CellDetail className="sm:hidden">
                <span>{template.assignedCycle}</span>
                <span>{schedule(template)}</span>
              </CellDetail>
            </PrimaryCell>
          );
        },
      },
      {
        id: "cycle",
        accessorFn: (row) => row.assignedCycle,
        header: ({ column }) => (
          <SortableHeader column={column} label={t("obligations.field.cycle")} />
        ),
        meta: { className: "hidden sm:table-cell" },
        cell: ({ row }) => <span className="tabular-nums">{row.original.assignedCycle}</span>,
      },
      {
        id: "schedule",
        accessorFn: (row) => row.dueDay,
        header: ({ column }) => <SortableHeader column={column} label={t("obligations.col.due")} />,
        meta: { className: "hidden sm:table-cell" },
        cell: ({ row }) => <span className="tabular-nums">{schedule(row.original)}</span>,
      },
      {
        id: "expected",
        accessorFn: (row) => row.expectedCents,
        header: ({ column }) => (
          <SortableHeader column={column} label={t("obligations.col.expected")} align="end" />
        ),
        meta: { align: "end" },
        cell: ({ row }) => <span className="font-medium">{money(row.original.expectedCents)}</span>,
      },
      {
        id: "actions",
        header: () => <span className="sr-only">{t("obligations.col.action")}</span>,
        cell: ({ row }) => {
          const template = row.original;
          return (
            <RowActions
              label={t("obligations.actionsFor", { name: template.name })}
              groups={[
                [
                  { label: t("obligations.edit"), onSelect: () => setTarget(template) },
                  { label: t("obligations.changeType"), onSelect: () => setChangingType(template) },
                  template.isActive
                    ? {
                        label: t("obligations.deactivate"),
                        destructive: true,
                        onSelect: () => setDeactivating(template),
                      }
                    : {
                        label: t("obligations.activate"),
                        onSelect: () => void setActive(template, true),
                      },
                ],
              ]}
            />
          );
        },
      },
    ];
  }, [money, obligationTypes, setActive, t, tc, secret]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground">{t("obligations.templatesNote")}</p>
        <Button size="sm" onClick={() => setChoosingKind(true)}>
          <Plus data-icon="inline-start" aria-hidden="true" />
          {t("obligations.newObligation")}
        </Button>
      </div>
      {loadError && (
        <Alert variant="destructive">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}
      <DataTable
        columns={columns}
        data={visible}
        getRowId={(row) => row.id}
        empty={
          <p className="px-3 py-6 text-center text-muted-foreground text-sm">
            {t("obligations.templatesEmpty")}
          </p>
        }
      />

      <TemplateDialog
        target={target}
        obligationTypes={obligationTypes}
        accounts={accounts}
        cards={cards}
        onClose={() => setTarget(null)}
        onSaved={async () => {
          setTarget(null);
          await Promise.all([reload(), onMutated()]);
          toast.add({ title: t("obligations.saved"), type: "success" });
        }}
      />

      <ObligationKindDialog
        open={choosingKind}
        onClose={() => setChoosingKind(false)}
        onPick={pickKind}
      />

      <SubscriptionDialog
        target={creatingSubscription ? "create" : null}
        cards={cards}
        accounts={accounts}
        onClose={() => setCreatingSubscription(false)}
        onSaved={async () => {
          setCreatingSubscription(false);
          await Promise.all([reload(), onMutated()]);
          toast.add({ title: t("obligations.saved"), type: "success" });
        }}
      />

      <ChangeTypeDialog
        template={changingType}
        obligationTypes={obligationTypes}
        accounts={accounts}
        cards={cards}
        onClose={() => setChangingType(null)}
        onChanged={async (count) => {
          setChangingType(null);
          await Promise.all([reload(), onMutated()]);
          toast.add({ title: t("obligations.changeTypeDone", { count }), type: "success" });
        }}
      />

      <ConfirmDialog
        open={deactivating !== null}
        title={t("obligations.deactivateTitle", { name: deactivating?.name ?? "" })}
        description={t("obligations.deactivateBody")}
        confirmLabel={t("obligations.deactivate")}
        onConfirm={() => {
          const template = deactivating;
          setDeactivating(null);
          if (template) void setActive(template, false);
        }}
        onClose={() => setDeactivating(null)}
      />
    </div>
  );
}
