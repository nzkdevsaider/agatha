import { type CivilDate, addDays } from "./calendar";
import { movementOfPayload } from "./movement";
import type { ProposalPayload } from "./schemas";

export type NotificationSeverity = "info" | "warning" | "critical";

export interface NotificationValue {
  format: "money" | "date" | "text" | "key";
  value: string | number;
}

export interface NotificationField {
  labelKey?: string;
  label?: string;
  values: NotificationValue[];
  separator?: string;
}

export interface NotificationAction {
  id: string;
  variant?: "default" | "outline";
  confirm?: boolean;
  href?: string;
}

export interface NotificationDraft {
  module: string;
  key: string;
  kind: string;
  severity: NotificationSeverity;
  entityType: string;
  entityId: string;
  params: Record<string, string | number>;
  fields: NotificationField[];
  scheduledFor: string;
  thumbnailUrl?: string | null;
  actions: NotificationAction[];
}

export interface AppNotification extends NotificationDraft {
  id: string;
  thumbnailUrl: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  resolvedAt: string | null;
}

export interface NotificationObligation {
  id: string;
  name: string;
  dueDate: CivilDate;
  maxGraceDays: number;
}

export interface NotificationTentativeMovement {
  obligationId: string;
  name: string;
  dueDate: CivilDate;
  category: string;
  expectedCents: number;
  accountName: string;
  counterpartyName?: string;
  preview: { beforeBalanceCents: number; afterBalanceCents: number };
}

export interface NotificationCard {
  id: string;
  label: string;
  isActive: boolean;
  isExpired: boolean;
  credit: { debtCents: number; limitCents: number | null; overLimit: boolean } | null;
}

export interface NotificationProposal {
  id: string;
  summary: string;
  source: string;
  createdAt: string;
  payload: ProposalPayload;
  preview: {
    isStale: boolean;
    invalidReason?: string;
    beforeBalances: Record<string, number>;
    afterBalances: Record<string, number>;
    deltaBalances: Record<string, number>;
  } | null;
}

export interface NotificationFormatters {
  t: (key: string, vars?: Record<string, string | number>) => string;
  money: (amountCents: number) => string;
  date: (civilDate: string) => string;
}

export const SEVERITY_RANK: Record<NotificationSeverity, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

export const deliveryInstant = (date: CivilDate) => {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return new Date(year, month - 1, day, 8).toISOString();
};

const laterOf = (a: CivilDate, b: CivilDate) => (a > b ? a : b);

function obligationDraft(
  kind: string,
  severity: NotificationSeverity,
  on: CivilDate,
  obligationId: string,
  params: NotificationDraft["params"],
  actions: NotificationAction[] = [],
): NotificationDraft {
  return {
    module: "obligations",
    key: `${kind}:${obligationId}`,
    kind,
    severity,
    entityType: "obligation",
    entityId: obligationId,
    params,
    fields: [],
    scheduledFor: deliveryInstant(on),
    actions,
  };
}

const field = (name: string, format: NotificationValue["format"], value: string | number) => ({
  labelKey: `notifications.field.${name}`,
  values: [{ format, value }],
});

const balanceChange = (label: string, before: number, after: number): NotificationField => ({
  label,
  values: [
    { format: "money", value: before },
    { format: "money", value: after },
  ],
  separator: " → ",
});

function tentativeFields(movement: NotificationTentativeMovement): NotificationField[] {
  const { accountName, counterpartyName, category, expectedCents, preview } = movement;
  return [
    field("account", "text", accountName),
    ...(counterpartyName ? [field("toAccount", "text", counterpartyName)] : []),
    field("category", "text", category),
    field("amount", "money", expectedCents),
    balanceChange(accountName, preview.beforeBalanceCents, preview.afterBalanceCents),
  ];
}

export function buildObligationNotifications(input: {
  today: CivilDate;
  prepareLeadDays: number;
  expiringLeadDays: number;
  obligations: NotificationObligation[];
  tentativeMovements: NotificationTentativeMovement[];
}): NotificationDraft[] {
  const { today, prepareLeadDays, expiringLeadDays } = input;
  const drafts: NotificationDraft[] = [];

  for (const { id, name, dueDate, maxGraceDays } of input.obligations) {
    const graceEnd = addDays(dueDate, maxGraceDays);

    if (today < dueDate) {
      drafts.push(
        obligationDraft("obligation.prepare", "info", addDays(dueDate, -prepareLeadDays), id, {
          name,
          date: dueDate,
        }),
      );
    }

    if (maxGraceDays > 0 && today <= graceEnd) {
      const warnOn = laterOf(addDays(graceEnd, -expiringLeadDays), addDays(dueDate, 1));
      drafts.push(
        obligationDraft("obligation.expiring", "warning", warnOn, id, { name, date: graceEnd }),
      );
    }

    drafts.push(
      obligationDraft("obligation.overdue", "critical", addDays(graceEnd, 1), id, {
        name,
        date: dueDate,
      }),
    );
  }

  for (const movement of input.tentativeMovements) {
    const { obligationId, name, dueDate } = movement;
    drafts.push({
      ...obligationDraft(
        "obligation.tentative",
        "info",
        dueDate,
        obligationId,
        { name, date: dueDate },
        [{ id: "pay" }, { id: "dismiss", variant: "outline", confirm: true }],
      ),
      fields: tentativeFields(movement),
    });
  }

  return drafts;
}

export function buildCardNotifications(
  today: CivilDate,
  cards: NotificationCard[],
): NotificationDraft[] {
  return cards.flatMap((card) => {
    if (!card.isActive) return [];
    const draft = (
      kind: string,
      severity: NotificationSeverity,
      params: NotificationDraft["params"],
    ): NotificationDraft => ({
      module: "obligations",
      key: `${kind}:${card.id}`,
      kind,
      severity,
      entityType: "card",
      entityId: card.id,
      params,
      fields: [],
      scheduledFor: deliveryInstant(today),
      actions: [{ id: "open", variant: "outline", href: "#/cards" }],
    });
    const drafts: NotificationDraft[] = [];
    if (card.isExpired) drafts.push(draft("card.expired", "critical", { label: card.label }));
    if (card.credit?.overLimit && card.credit.limitCents !== null) {
      drafts.push(
        draft("card.overLimit", "warning", {
          label: card.label,
          debtCents: card.credit.debtCents,
          limitCents: card.credit.limitCents,
        }),
      );
    }
    return drafts;
  });
}

function proposalFields(
  { payload, preview, source }: NotificationProposal,
  accountName: (id: string) => string,
): NotificationField[] {
  const fields: NotificationField[] = [];
  if (preview?.isStale) fields.push(field("warning", "key", "notifications.stale"));
  if (preview?.invalidReason) fields.push(field("warning", "text", preview.invalidReason));

  if (payload.action === "create_transactions") {
    payload.data.transactions.forEach((transaction, index) => {
      fields.push({
        label: `#${index + 1}`,
        values: [
          { format: "date", value: transaction.occurredOn },
          { format: "text", value: accountName(transaction.accountId) },
          { format: "text", value: transaction.description },
          { format: "text", value: transaction.category },
          { format: "money", value: transaction.amountCents },
        ],
        separator: " · ",
      });
    });
  } else {
    const movement = movementOfPayload(payload);
    if (movement.date) fields.push(field("date", "date", movement.date));
    if (movement.accountId) {
      fields.push(field("account", "text", accountName(movement.accountId)));
    }
    if (movement.counterpartyId) {
      fields.push(field("toAccount", "text", accountName(movement.counterpartyId)));
    }
    if (movement.category) fields.push(field("category", "text", movement.category));
    if (movement.amountCents !== undefined) {
      fields.push(field("amount", "money", movement.amountCents));
    }
    if (movement.description) fields.push(field("description", "text", movement.description));
  }

  fields.push(field("source", "key", `notifications.source.${source}`));

  for (const [id, delta] of Object.entries(preview?.deltaBalances ?? {})) {
    if (delta === 0) continue;
    fields.push(
      balanceChange(
        accountName(id),
        preview?.beforeBalances[id] ?? 0,
        preview?.afterBalances[id] ?? 0,
      ),
    );
  }
  return fields;
}

export function buildProposalNotifications(
  proposals: NotificationProposal[],
  accountName: (id: string) => string,
): NotificationDraft[] {
  return proposals.map((proposal) => {
    const receiptId =
      "receiptId" in proposal.payload.data ? proposal.payload.data.receiptId : undefined;
    return {
      module: "proposals",
      key: `proposal.pending:${proposal.id}`,
      kind: "proposal.pending",
      severity: "info",
      entityType: "proposal",
      entityId: proposal.id,
      params: { summary: proposal.summary },
      fields: proposalFields(proposal, accountName),
      scheduledFor: proposal.createdAt,
      thumbnailUrl: receiptId ? `/api/receipts/${receiptId}` : null,
      actions: [{ id: "approve" }, { id: "reject", variant: "outline", confirm: true }],
    };
  });
}

const CENTS_PARAMS: Record<string, string> = { debtCents: "debt", limitCents: "limit" };

const escapeMarkdown = (text: string) => text.replace(/[\\`*_[\]<>|~#]/g, "\\$&");

export function renderNotification(
  notification: Pick<AppNotification, "kind" | "params" | "fields" | "actions">,
  { t, money, date }: NotificationFormatters,
) {
  const format = ({ format: kind, value }: NotificationValue) => {
    if (kind === "money") return money(Number(value));
    if (kind === "date") return date(String(value));
    if (kind === "key") return t(String(value));
    return String(value);
  };
  const vars = Object.fromEntries(
    Object.entries(notification.params).map(([name, value]) => {
      if (name in CENTS_PARAMS) return [CENTS_PARAMS[name] as string, money(Number(value))];
      return [name, name === "date" ? date(String(value)) : String(value)];
    }),
  );
  const escapedVars = Object.fromEntries(
    Object.entries(vars).map(([name, value]) => [name, escapeMarkdown(value)]),
  );
  const list = notification.fields
    .map((entry) => {
      const label = entry.labelKey ? t(entry.labelKey) : escapeMarkdown(entry.label ?? "");
      const values = entry.values.map((value) => escapeMarkdown(format(value)));
      return `- **${label}:** ${values.join(entry.separator ?? " · ")}`;
    })
    .join("\n");

  return {
    title: t(`notifications.kind.${notification.kind}.title`, vars),
    description: [t(`notifications.kind.${notification.kind}.body`, escapedVars), list]
      .filter(Boolean)
      .join("\n\n"),
    actions: notification.actions.map((action) => ({
      ...action,
      label: t(`notifications.action.${action.id}`),
    })),
  };
}
