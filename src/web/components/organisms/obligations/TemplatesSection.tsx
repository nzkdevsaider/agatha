import {
  DataTable,
  type DataTableFeatures,
  SortableHeader,
} from "@/components/organisms/data-table";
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
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { useI18n } from "@/i18n";
import {
  type AccountView,
  type CardView,
  type ObligationTypeView,
  type TemplateView,
  api,
} from "@/lib/api";
import { useCatalogRefresh } from "@/lib/catalog-events";
import type { ColumnDef } from "@tanstack/react-table";
import { EllipsisVertical, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { SubscriptionDialog } from "../subscriptions/SubscriptionDialog";
import { ChangeTypeDialog } from "./ChangeTypeDialog";
import { type ObligationKind, ObligationKindDialog } from "./ObligationKindDialog";
import { TemplateDialog, type TemplateTarget } from "./TemplateDialog";
import { localizeTypeName } from "./form";

interface TemplatesSectionProps {
  accounts: AccountView[];
  onMutated: () => Promise<void>;
}

export function TemplatesSection({ accounts, onMutated }: TemplatesSectionProps) {
  const { t, tc, money, secret } = useI18n();
  const [templates, setTemplates] = useState<TemplateView[]>([]);
  const [obligationTypes, setObligationTypes] = useState<ObligationTypeView[]>([]);
  const [cards, setCards] = useState<CardView[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [target, setTarget] = useState<TemplateTarget | null>(null);
  const [deactivating, setDeactivating] = useState<TemplateView | null>(null);
  const [choosingKind, setChoosingKind] = useState(false);
  const [creatingSubscription, setCreatingSubscription] = useState(false);
  const [changingType, setChangingType] = useState<TemplateView | null>(null);

  const load = useCallback(async () => {
    try {
      const [types, list, cardList] = await Promise.all([
        api.getObligationTypes(),
        api.getTemplates(),
        api.getCards(),
      ]);
      setObligationTypes(types.items);
      setTemplates(list.items);
      setCards(cardList.items);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t("obligations.loadFailed"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);
  useCatalogRefresh(load);

  const setActive = useCallback(
    async (template: TemplateView, isActive: boolean) => {
      try {
        await api.updateTemplate(template.id, { isActive });
        await Promise.all([load(), onMutated()]);
        toast.add({ title: t("obligations.saved"), type: "success" });
      } catch (err) {
        toast.add({
          title: err instanceof Error ? err.message : t("obligations.saveFailed"),
          type: "error",
        });
      }
    },
    [load, onMutated, t],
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

  const columns = useMemo<ColumnDef<DataTableFeatures, TemplateView>[]>(
    () => [
      {
        id: "name",
        accessorFn: (row) => row.name,
        header: ({ column }) => (
          <SortableHeader column={column} label={t("obligations.col.obligation")} />
        ),
        cell: ({ row }) => {
          const template = row.original;
          const type = obligationTypes.find((item) => item.id === template.obligationTypeId);
          return (
            <div className="flex min-w-0 max-w-96 flex-col gap-0.5 whitespace-normal">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium [overflow-wrap:anywhere]">
                  {secret(template.name)}
                </span>
                {!template.isActive && <Badge variant="outline">{t("obligations.inactive")}</Badge>}
              </div>
              <span className="text-muted-foreground text-xs tabular-nums">
                {[
                  type ? localizeTypeName(t, type.slug, type.name) : null,
                  template.assignedCycle,
                  t("obligations.dueDay", { day: template.dueDay }),
                  template.maxGraceDays > 0
                    ? tc("obligations.graceDays", template.maxGraceDays)
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
          );
        },
      },
      {
        id: "expected",
        accessorFn: (row) => row.expectedCents,
        header: ({ column }) => (
          <SortableHeader column={column} label={t("obligations.col.expected")} align="end" />
        ),
        cell: ({ row }) => (
          <div className="text-right font-medium tabular-nums">
            {money(row.original.expectedCents)}
          </div>
        ),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">{t("obligations.col.action")}</span>,
        cell: ({ row }) => {
          const template = row.original;
          return (
            <div className="flex justify-end">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("obligations.actionsFor", { name: template.name })}
                    />
                  }
                >
                  <EllipsisVertical aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => setTarget(template)}>
                      {t("obligations.edit")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setChangingType(template)}>
                      {t("obligations.changeType")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant={template.isActive ? "destructive" : "default"}
                      onClick={() =>
                        template.isActive
                          ? setDeactivating(template)
                          : void setActive(template, true)
                      }
                    >
                      {template.isActive ? t("obligations.deactivate") : t("obligations.activate")}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      },
    ],
    [money, obligationTypes, setActive, t, tc, secret],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t("obligations.templatesTitle")}</h2>
        </CardTitle>
        <CardDescription>{t("obligations.templatesNote")}</CardDescription>
        <CardAction>
          <Button size="sm" onClick={() => setChoosingKind(true)}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("obligations.newObligation")}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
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
      </CardContent>

      <TemplateDialog
        target={target}
        obligationTypes={obligationTypes}
        accounts={accounts}
        cards={cards}
        onClose={() => setTarget(null)}
        onSaved={async () => {
          setTarget(null);
          await Promise.all([load(), onMutated()]);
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
          await Promise.all([load(), onMutated()]);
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
          await Promise.all([load(), onMutated()]);
          toast.add({ title: t("obligations.changeTypeDone", { count }), type: "success" });
        }}
      />

      <AlertDialog
        open={deactivating !== null}
        onOpenChange={(open) => !open && setDeactivating(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("obligations.deactivateTitle", { name: deactivating?.name ?? "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("obligations.deactivateBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("obligations.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const template = deactivating;
                setDeactivating(null);
                if (template) void setActive(template, false);
              }}
            >
              {t("obligations.deactivate")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
