import { type CivilDate, addDays, daysBetweenInclusive, formatCivilDate } from "./calendar";

export type NotificationSeverity = "info" | "warning" | "critical";

export type NotificationAction =
  | { type: "pay_obligation"; obligationId: string }
  | { type: "review_proposal"; proposalId: string }
  | { type: "open_card"; cardId: string };

export interface AppNotification {
  id: string;
  module: string;
  kind: string;
  severity: NotificationSeverity;
  on: CivilDate;
  entityType: string;
  entityId: string;
  params: Record<string, string | number>;
  action?: NotificationAction;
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
  createdAt: string;
}

const SEVERITY_RANK: Record<NotificationSeverity, number> = { critical: 0, warning: 1, info: 2 };

export function compareNotifications(a: AppNotification, b: AppNotification): number {
  return (
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
    a.on.localeCompare(b.on) ||
    a.id.localeCompare(b.id)
  );
}

function obligationNotification(
  kind: string,
  severity: NotificationSeverity,
  on: CivilDate,
  obligation: { id: string },
  params: AppNotification["params"],
  action?: NotificationAction,
): AppNotification {
  return {
    id: `${kind}:${obligation.id}`,
    module: "obligations",
    kind,
    severity,
    on,
    entityType: "obligation",
    entityId: obligation.id,
    params,
    ...(action ? { action } : {}),
  };
}

export function buildObligationNotifications(input: {
  today: CivilDate;
  prepareLeadDays: number;
  expiringLeadDays: number;
  obligations: NotificationObligation[];
  tentativeMovements: NotificationTentativeMovement[];
}): AppNotification[] {
  const { today, prepareLeadDays, expiringLeadDays } = input;
  const notifications: AppNotification[] = [];

  for (const obligation of input.obligations) {
    const { dueDate, name } = obligation;
    const graceEnd = addDays(dueDate, obligation.maxGraceDays);

    if (addDays(dueDate, -prepareLeadDays) <= today && today < dueDate) {
      notifications.push(
        obligationNotification("obligation.prepare", "info", dueDate, obligation, {
          name,
          date: dueDate,
          days: daysBetweenInclusive(today, dueDate) - 1,
        }),
      );
    }

    if (
      obligation.maxGraceDays > 0 &&
      today > dueDate &&
      addDays(graceEnd, -expiringLeadDays) <= today &&
      today <= graceEnd
    ) {
      notifications.push(
        obligationNotification("obligation.expiring", "warning", graceEnd, obligation, {
          name,
          date: graceEnd,
        }),
      );
    }

    if (today > graceEnd) {
      notifications.push(
        obligationNotification("obligation.overdue", "critical", addDays(graceEnd, 1), obligation, {
          name,
          date: dueDate,
        }),
      );
    }
  }

  for (const movement of input.tentativeMovements) {
    notifications.push(
      obligationNotification(
        "obligation.tentative",
        "info",
        movement.dueDate,
        { id: movement.obligationId },
        { name: movement.name, date: movement.dueDate },
        { type: "pay_obligation", obligationId: movement.obligationId },
      ),
    );
  }

  return notifications;
}

export function buildCardNotifications(
  today: CivilDate,
  cards: NotificationCard[],
): AppNotification[] {
  const notifications: AppNotification[] = [];
  for (const card of cards) {
    if (!card.isActive) continue;
    const base = {
      module: "obligations",
      on: today,
      entityType: "card",
      entityId: card.id,
      action: { type: "open_card", cardId: card.id } as const,
    };
    if (card.isExpired) {
      notifications.push({
        ...base,
        id: `card.expired:${card.id}`,
        kind: "card.expired",
        severity: "critical",
        params: { label: card.label },
      });
    }
    if (card.credit?.overLimit && card.credit.limitCents !== null) {
      notifications.push({
        ...base,
        id: `card.overLimit:${card.id}`,
        kind: "card.overLimit",
        severity: "warning",
        params: {
          label: card.label,
          debtCents: card.credit.debtCents,
          limitCents: card.credit.limitCents,
        },
      });
    }
  }
  return notifications;
}

export function buildProposalNotifications(proposals: NotificationProposal[]): AppNotification[] {
  return proposals.map((proposal) => ({
    id: `proposal.pending:${proposal.id}`,
    module: "proposals",
    kind: "proposal.pending",
    severity: "info",
    on: formatCivilDate(new Date(proposal.createdAt)),
    entityType: "proposal",
    entityId: proposal.id,
    params: { summary: proposal.summary },
    action: { type: "review_proposal", proposalId: proposal.id },
  }));
}
