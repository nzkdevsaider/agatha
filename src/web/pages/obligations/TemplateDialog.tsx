import { Dialog } from "@/components/legacy-dialog";
import { type FormEvent, useState } from "react";
import { useI18n } from "../../i18n";
import { type AccountView, type ObligationTypeView, type TemplateView, api } from "../../lib/api";
import {
  ErrorAlert,
  Field,
  autofocus,
  controlClass,
  dollarsToCents,
  localizeTypeName,
  primaryButtonClass,
  secondaryButtonClass,
} from "./form";

type Cycle = "Q15" | "Q30";
type Cadence = "semi_monthly" | "monthly" | "annual";

export type TemplateTarget = "create" | TemplateView;

interface TemplateDialogProps {
  target: TemplateTarget | null;
  obligationTypes: ObligationTypeView[];
  accounts: AccountView[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function TemplateDialog({ target, ...formProps }: TemplateDialogProps) {
  const { t } = useI18n();
  const title =
    target === null
      ? ""
      : target === "create"
        ? t("obligations.createTitle")
        : t("obligations.editTitle", { name: target.name });
  return (
    <Dialog open={target !== null} onClose={formProps.onClose} title={title}>
      {target && <TemplateForm target={target} {...formProps} />}
    </Dialog>
  );
}

function TemplateForm({
  target,
  obligationTypes,
  accounts,
  onClose,
  onSaved,
}: Omit<TemplateDialogProps, "target"> & { target: TemplateTarget }) {
  const { t } = useI18n();
  const editing = target === "create" ? null : target;
  const checkingAccounts = accounts.filter((account) => account.type === "Checking");
  const cardAccounts = accounts.filter(
    (account) => account.type === "CreditCard" || account.type === "Checking",
  );

  const [name, setName] = useState(editing?.name ?? "");
  const [obligationTypeId, setObligationTypeId] = useState(
    editing?.obligationTypeId ??
      obligationTypes.find((type) => type.slug === "services")?.id ??
      obligationTypes[0]?.id ??
      "",
  );
  const [assignedCycle, setAssignedCycle] = useState<Cycle>(editing?.assignedCycle ?? "Q15");
  const [expected, setExpected] = useState(editing ? (editing.expectedCents / 100).toFixed(2) : "");
  const [dueDay, setDueDay] = useState(String(editing?.dueDay ?? 15));
  const [maxGraceDays, setMaxGraceDays] = useState(String(editing?.maxGraceDays ?? 0));
  const [cadence, setCadence] = useState<Cadence>("monthly");
  const [dueMonth, setDueMonth] = useState("10");
  const [category, setCategory] = useState("Utilities");
  const [payFromId, setPayFromId] = useState(checkingAccounts[0]?.id ?? accounts[0]?.id ?? "");
  const [cardMode, setCardMode] = useState<"existing" | "new">("existing");
  const [linkedAccountId, setLinkedAccountId] = useState(
    cardAccounts.find((account) => account.type === "CreditCard")?.id ?? cardAccounts[0]?.id ?? "",
  );
  const [cardBank, setCardBank] = useState("");
  const [cardProvider, setCardProvider] = useState("VISA");
  const [cardLast4, setCardLast4] = useState("");
  const [cardClosingDay, setCardClosingDay] = useState("17");
  const [cardInterestPct, setCardInterestPct] = useState("2");
  const [cardOpening, setCardOpening] = useState("0");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isCardType =
    obligationTypes.find((type) => type.id === obligationTypeId)?.handlerKind === "card";

  async function submit(event: FormEvent) {
    event.preventDefault();
    const expectedCents = dollarsToCents(expected);
    if (expectedCents === null || expectedCents < 0) {
      setError(t("obligations.invalidExpected"));
      return;
    }
    setPending(true);
    setError(null);
    const common = {
      name: name.trim(),
      expectedCents,
      assignedCycle,
      dueDay: Number(dueDay) || 15,
      maxGraceDays: Math.min(30, Math.max(0, Number(maxGraceDays) || 0)),
      obligationTypeId,
    };
    try {
      if (editing) {
        await api.updateTemplate(editing.id, common);
      } else {
        const base = {
          ...common,
          type: (isCardType ? "Transfer" : "RealExpense") as "RealExpense" | "Transfer",
          category: isCardType ? "Debt" : category.trim() || "Utilities",
          cadence,
          dueMonth: cadence === "annual" ? Number(dueMonth) || 1 : null,
          accountId: payFromId,
        };
        if (!isCardType) {
          await api.createTemplate(base);
        } else if (cardMode === "existing") {
          await api.createTemplate({ ...base, linkedAccountId });
        } else {
          const openingCents = dollarsToCents(cardOpening) ?? 0;
          await api.createTemplate({
            ...base,
            cardAccount: {
              name: name.trim(),
              type: "CreditCard",
              openingBalanceCents: openingCents > 0 ? -openingCents : openingCents,
              bank: cardBank.trim() || null,
              provider: cardProvider.trim() || null,
              last4: cardLast4.trim().length === 4 ? cardLast4.trim() : null,
              dueDay: Number(dueDay) || 15,
              closingDay: Number(cardClosingDay) || 17,
              monthlyInterestBps: Math.round(Number(cardInterestPct || "0") * 100),
            },
          });
        }
      }
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("obligations.saveFailed"));
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label={t("obligations.field.name")}>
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
        </div>
        <Field label={t("obligations.field.type")}>
          {(id) => (
            <select
              id={id}
              value={obligationTypeId}
              onChange={(event) => setObligationTypeId(event.target.value)}
              className={controlClass}
            >
              {obligationTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {localizeTypeName(t, type.slug, type.name)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t("obligations.field.expected")}>
          {(id) => (
            <input
              id={id}
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              required
              value={expected}
              onChange={(event) => setExpected(event.target.value)}
              className={`${controlClass} tabular-nums`}
            />
          )}
        </Field>
        <Field label={t("obligations.field.cycle")}>
          {(id) => (
            <select
              id={id}
              value={assignedCycle}
              onChange={(event) => setAssignedCycle(event.target.value as Cycle)}
              className={controlClass}
            >
              <option value="Q15">Q15</option>
              <option value="Q30">Q30</option>
            </select>
          )}
        </Field>
        <Field label={t("obligations.field.dueDay")}>
          {(id) => (
            <input
              id={id}
              type="number"
              min="1"
              max="31"
              value={dueDay}
              onChange={(event) => setDueDay(event.target.value)}
              className={`${controlClass} tabular-nums`}
            />
          )}
        </Field>
        <Field label={t("obligations.field.grace")}>
          {(id) => (
            <input
              id={id}
              type="number"
              min="0"
              max="30"
              value={maxGraceDays}
              onChange={(event) => setMaxGraceDays(event.target.value)}
              className={`${controlClass} tabular-nums`}
            />
          )}
        </Field>
        {!editing && (
          <>
            <Field label={t("obligations.field.cadence")}>
              {(id) => (
                <select
                  id={id}
                  value={cadence}
                  onChange={(event) => setCadence(event.target.value as Cadence)}
                  className={controlClass}
                >
                  <option value="monthly">{t("obligations.cadence.monthly")}</option>
                  <option value="semi_monthly">{t("obligations.cadence.semi_monthly")}</option>
                  <option value="annual">{t("obligations.cadence.annual")}</option>
                </select>
              )}
            </Field>
            {cadence === "annual" ? (
              <Field label={t("obligations.field.dueMonth")}>
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    min="1"
                    max="12"
                    value={dueMonth}
                    onChange={(event) => setDueMonth(event.target.value)}
                    className={`${controlClass} tabular-nums`}
                  />
                )}
              </Field>
            ) : (
              <Field label={t("obligations.field.category")}>
                {(id) => (
                  <input
                    id={id}
                    type="text"
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                    className={controlClass}
                  />
                )}
              </Field>
            )}
            <Field label={t("obligations.field.payFrom")}>
              {(id) => (
                <select
                  id={id}
                  value={payFromId}
                  onChange={(event) => setPayFromId(event.target.value)}
                  className={controlClass}
                >
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </>
        )}
      </div>

      {!editing && isCardType && (
        <div className="grid gap-4 rounded-lg border border-line bg-elevated p-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label={t("obligations.card.mode")}>
              {(id) => (
                <select
                  id={id}
                  value={cardMode}
                  onChange={(event) => setCardMode(event.target.value as "existing" | "new")}
                  className={controlClass}
                >
                  <option value="existing">{t("obligations.card.existing")}</option>
                  <option value="new">{t("obligations.card.new")}</option>
                </select>
              )}
            </Field>
          </div>
          {cardMode === "existing" ? (
            <div className="sm:col-span-2">
              <Field label={t("obligations.card.account")}>
                {(id) => (
                  <select
                    id={id}
                    value={linkedAccountId}
                    onChange={(event) => setLinkedAccountId(event.target.value)}
                    className={controlClass}
                  >
                    {cardAccounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
          ) : (
            <>
              <Field label={t("obligations.card.bank")}>
                {(id) => (
                  <input
                    id={id}
                    type="text"
                    value={cardBank}
                    onChange={(event) => setCardBank(event.target.value)}
                    className={controlClass}
                  />
                )}
              </Field>
              <Field label={t("obligations.card.provider")}>
                {(id) => (
                  <input
                    id={id}
                    type="text"
                    value={cardProvider}
                    onChange={(event) => setCardProvider(event.target.value)}
                    className={controlClass}
                  />
                )}
              </Field>
              <Field label={t("obligations.card.last4")}>
                {(id) => (
                  <input
                    id={id}
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={cardLast4}
                    onChange={(event) => setCardLast4(event.target.value)}
                    className={`${controlClass} tabular-nums`}
                  />
                )}
              </Field>
              <Field label={t("obligations.card.closingDay")}>
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    min="1"
                    max="31"
                    value={cardClosingDay}
                    onChange={(event) => setCardClosingDay(event.target.value)}
                    className={`${controlClass} tabular-nums`}
                  />
                )}
              </Field>
              <Field label={t("obligations.card.interest")}>
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    step="0.1"
                    value={cardInterestPct}
                    onChange={(event) => setCardInterestPct(event.target.value)}
                    className={`${controlClass} tabular-nums`}
                  />
                )}
              </Field>
              <Field label={t("obligations.card.opening")}>
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    step="0.01"
                    value={cardOpening}
                    onChange={(event) => setCardOpening(event.target.value)}
                    className={`${controlClass} tabular-nums`}
                  />
                )}
              </Field>
            </>
          )}
        </div>
      )}

      <ErrorAlert message={error} />
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <button type="button" onClick={onClose} disabled={pending} className={secondaryButtonClass}>
          {t("obligations.cancel")}
        </button>
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending
            ? t("obligations.saving")
            : editing
              ? t("obligations.save")
              : t("obligations.create")}
        </button>
      </div>
    </form>
  );
}
