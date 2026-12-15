import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Card } from "../../components/ui/card";
import { Dialog } from "../../components/ui/dialog";
import { useI18n } from "../../i18n";
import { type AccountView, type ObligationTypeView, type TemplateView, api } from "../../lib/api";
import { TemplateDialog, type TemplateTarget } from "./TemplateDialog";
import {
  ErrorAlert,
  Field,
  autofocus,
  controlClass,
  dangerButtonClass,
  localizeTypeName,
  primaryButtonClass,
  secondaryButtonClass,
} from "./form";

interface TemplatesSectionProps {
  accounts: AccountView[];
  onMutated: () => Promise<void>;
}

export function TemplatesSection({ accounts, onMutated }: TemplatesSectionProps) {
  const { t, tc, money } = useI18n();
  const [templates, setTemplates] = useState<TemplateView[]>([]);
  const [obligationTypes, setObligationTypes] = useState<ObligationTypeView[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [target, setTarget] = useState<TemplateTarget | null>(null);
  const [typeDialogOpen, setTypeDialogOpen] = useState(false);
  const [deactivating, setDeactivating] = useState<TemplateView | null>(null);

  const load = useCallback(async () => {
    try {
      const [types, list] = await Promise.all([api.getObligationTypes(), api.getTemplates()]);
      setObligationTypes(types.items);
      setTemplates(list.items);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t("obligations.loadFailed"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function refreshAfterChange() {
    await Promise.all([load(), onMutated()]);
    setNotice(t("obligations.saved"));
  }

  async function saveTemplate() {
    await refreshAfterChange();
    setTarget(null);
  }

  async function activate(template: TemplateView) {
    setNotice(null);
    try {
      await api.updateTemplate(template.id, { isActive: true });
      await refreshAfterChange();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t("obligations.saveFailed"));
    }
  }

  async function confirmDeactivate(template: TemplateView) {
    await api.updateTemplate(template.id, { isActive: false });
    await refreshAfterChange();
    setDeactivating(null);
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{t("obligations.templatesTitle")}</h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTypeDialogOpen(true)}
            className={secondaryButtonClass}
          >
            {t("obligations.newType")}
          </button>
          <button type="button" onClick={() => setTarget("create")} className={primaryButtonClass}>
            {t("obligations.newObligation")}
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-3">
        <ErrorAlert message={loadError} />
        {notice && (
          <output className="block rounded-lg bg-positive/10 px-3 py-2 text-sm text-positive">
            {notice}
          </output>
        )}
      </div>

      {templates.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">{t("obligations.templatesEmpty")}</p>
      ) : (
        <div className="mt-4 relative overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted-foreground">
              <tr className="border-b border-line">
                <th scope="col" className="px-3 py-2 font-medium">
                  {t("obligations.col.obligation")}
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t("obligations.col.type")}
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t("obligations.col.cycle")}
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t("obligations.col.dueDay")}
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t("obligations.col.grace")}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {t("obligations.col.expected")}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {t("obligations.col.action")}
                </th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {templates.map((template) => {
                const type = obligationTypes.find((item) => item.id === template.obligationTypeId);
                return (
                  <tr
                    key={template.id}
                    className={`border-b border-line last:border-b-0 ${template.isActive ? "" : "text-muted-foreground"}`}
                  >
                    <td className="max-w-64 px-3 py-2.5">
                      <div className="break-words font-medium">{template.name}</div>
                      {!template.isActive && (
                        <div className="text-xs">{t("obligations.inactive")}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {type ? localizeTypeName(t, type.slug, type.name) : ""}
                    </td>
                    <td className="px-3 py-2.5">{template.assignedCycle}</td>
                    <td className="px-3 py-2.5">
                      {t("obligations.dueDay", { day: template.dueDay })}
                    </td>
                    <td className="px-3 py-2.5">
                      {template.maxGraceDays > 0
                        ? tc("obligations.graceDays", template.maxGraceDays)
                        : t("obligations.noGrace")}
                    </td>
                    <td className="px-3 py-2.5 text-right">{money(template.expectedCents)}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setTarget(template)}
                          className={secondaryButtonClass}
                        >
                          {t("obligations.edit")}
                          <span className="sr-only"> {template.name}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            template.isActive ? setDeactivating(template) : void activate(template)
                          }
                          className={secondaryButtonClass}
                        >
                          {template.isActive
                            ? t("obligations.deactivate")
                            : t("obligations.activate")}
                          <span className="sr-only"> {template.name}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <TemplateDialog
        target={target}
        obligationTypes={obligationTypes}
        accounts={accounts}
        onClose={() => setTarget(null)}
        onSaved={saveTemplate}
      />
      <TypeDialog
        open={typeDialogOpen}
        onClose={() => setTypeDialogOpen(false)}
        onCreated={(type) => {
          setObligationTypes((previous) => [...previous, type]);
          setTypeDialogOpen(false);
          setNotice(t("obligations.saved"));
        }}
      />
      <Dialog
        open={deactivating !== null}
        onClose={() => setDeactivating(null)}
        title={deactivating ? t("obligations.deactivateTitle", { name: deactivating.name }) : ""}
      >
        {deactivating && (
          <DeactivateForm
            template={deactivating}
            onCancel={() => setDeactivating(null)}
            onConfirm={confirmDeactivate}
          />
        )}
      </Dialog>
    </Card>
  );
}

function TypeDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (type: ObligationTypeView) => void;
}) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onClose={onClose} title={t("obligations.newTypeTitle")}>
      {open && <TypeForm onCancel={onClose} onCreated={onCreated} />}
    </Dialog>
  );
}

function TypeForm({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: (type: ObligationTypeView) => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await api.createObligationType({ name: name.trim() });
      onCreated(response.item);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("obligations.saveFailed"));
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4 p-5">
      <Field label={t("obligations.typeName")}>
        {(id) => (
          <input
            id={id}
            type="text"
            required
            {...autofocus}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={controlClass}
          />
        )}
      </Field>
      <ErrorAlert message={error} />
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <button
          type="button"
          onClick={onCancel}
          disabled={pending}
          className={secondaryButtonClass}
        >
          {t("obligations.cancel")}
        </button>
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? t("obligations.saving") : t("obligations.create")}
        </button>
      </div>
    </form>
  );
}

function DeactivateForm({
  template,
  onCancel,
  onConfirm,
}: {
  template: TemplateView;
  onCancel: () => void;
  onConfirm: (template: TemplateView) => Promise<void>;
}) {
  const { t } = useI18n();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      await onConfirm(template);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("obligations.saveFailed"));
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 p-5">
      <p className="text-sm">{t("obligations.deactivateBody")}</p>
      <ErrorAlert message={error} />
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={pending}
          {...autofocus}
          className={secondaryButtonClass}
        >
          {t("obligations.cancel")}
        </button>
        <button
          type="button"
          onClick={() => void confirm()}
          disabled={pending}
          className={dangerButtonClass}
        >
          {pending ? t("obligations.saving") : t("obligations.deactivate")}
        </button>
      </div>
    </div>
  );
}
