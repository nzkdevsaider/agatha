import { describe, expect, test } from "bun:test";
import type { CivilDate } from "../../src/core/calendar";
import {
  type NotificationCard,
  type NotificationObligation,
  buildCardNotifications,
  buildObligationNotifications,
  buildProposalNotifications,
} from "../../src/core/notifications";

const obligation = (overrides: Partial<NotificationObligation> = {}): NotificationObligation => ({
  id: "ob-1",
  name: "Smart Fit",
  dueDate: "2026-12-20",
  maxGraceDays: 0,
  ...overrides,
});

const kindsOn = (
  today: CivilDate,
  obligations: NotificationObligation[],
  tentativeObligationIds: string[] = [],
) =>
  buildObligationNotifications({
    today,
    prepareLeadDays: 3,
    expiringLeadDays: 1,
    obligations,
    tentativeMovements: tentativeObligationIds.map((obligationId) => ({
      obligationId,
      name: "Smart Fit",
      dueDate: "2026-12-20" as CivilDate,
    })),
  }).map((n) => n.kind);

describe("obligation notifications", () => {
  test("prepare starts exactly lead days before the due date", () => {
    expect(kindsOn("2026-12-16", [obligation()])).toEqual([]);
    expect(kindsOn("2026-12-17", [obligation()])).toEqual(["obligation.prepare"]);
    expect(kindsOn("2026-12-19", [obligation()])).toEqual(["obligation.prepare"]);
  });

  test("prepare carries a stable id, params and the due date", () => {
    const [notification] = buildObligationNotifications({
      today: "2026-12-18",
      prepareLeadDays: 3,
      expiringLeadDays: 1,
      obligations: [obligation()],
      tentativeMovements: [],
    });
    expect(notification).toEqual({
      id: "obligation.prepare:ob-1",
      module: "obligations",
      kind: "obligation.prepare",
      severity: "info",
      on: "2026-12-20",
      entityType: "obligation",
      entityId: "ob-1",
      params: { name: "Smart Fit", date: "2026-12-20", days: 2 },
    });
  });

  test("prepare respects a custom lead and stops on the due date", () => {
    const base = { prepareLeadDays: 1, expiringLeadDays: 1, tentativeMovements: [] };
    const run = (today: CivilDate) =>
      buildObligationNotifications({ ...base, today, obligations: [obligation()] }).map(
        (n) => n.kind,
      );
    expect(run("2026-12-18")).toEqual([]);
    expect(run("2026-12-19")).toEqual(["obligation.prepare"]);
    expect(run("2026-12-20")).toEqual([]);
  });

  test("a tentative movement appears on the due date with a pay action", () => {
    const notifications = buildObligationNotifications({
      today: "2026-12-20",
      prepareLeadDays: 3,
      expiringLeadDays: 1,
      obligations: [obligation()],
      tentativeMovements: [{ obligationId: "ob-1", name: "Smart Fit", dueDate: "2026-12-20" }],
    });
    expect(notifications).toEqual([
      {
        id: "obligation.tentative:ob-1",
        module: "obligations",
        kind: "obligation.tentative",
        severity: "info",
        on: "2026-12-20",
        entityType: "obligation",
        entityId: "ob-1",
        params: { name: "Smart Fit", date: "2026-12-20" },
        action: { type: "pay_obligation", obligationId: "ob-1" },
      },
    ]);
  });

  test("expiring only applies with grace days, inside the last lead days of the grace", () => {
    const withGrace = obligation({ maxGraceDays: 3 });
    expect(kindsOn("2026-12-21", [withGrace])).toEqual([]);
    expect(kindsOn("2026-12-22", [withGrace])).toEqual(["obligation.expiring"]);
    expect(kindsOn("2026-12-23", [withGrace])).toEqual(["obligation.expiring"]);
    expect(kindsOn("2026-12-22", [obligation()])).toEqual(["obligation.overdue"]);
  });

  test("expiring reports the last day of the grace period", () => {
    const [notification] = buildObligationNotifications({
      today: "2026-12-22",
      prepareLeadDays: 3,
      expiringLeadDays: 1,
      obligations: [obligation({ maxGraceDays: 3 })],
      tentativeMovements: [],
    });
    expect(notification).toMatchObject({
      id: "obligation.expiring:ob-1",
      severity: "warning",
      on: "2026-12-23",
      params: { name: "Smart Fit", date: "2026-12-23" },
    });
  });

  test("overdue starts the day after the due date without grace and after the grace with it", () => {
    expect(kindsOn("2026-12-20", [obligation()])).toEqual([]);
    expect(kindsOn("2026-12-21", [obligation()])).toEqual(["obligation.overdue"]);
    const withGrace = obligation({ maxGraceDays: 3 });
    expect(kindsOn("2026-12-23", [withGrace])).toEqual(["obligation.expiring"]);
    expect(kindsOn("2026-12-24", [withGrace])).toEqual(["obligation.overdue"]);
  });

  test("overdue is critical and keeps the original due date in its params", () => {
    const [notification] = buildObligationNotifications({
      today: "2026-12-30",
      prepareLeadDays: 3,
      expiringLeadDays: 1,
      obligations: [obligation({ maxGraceDays: 3 })],
      tentativeMovements: [],
    });
    expect(notification).toMatchObject({
      id: "obligation.overdue:ob-1",
      severity: "critical",
      params: { name: "Smart Fit", date: "2026-12-20" },
    });
  });
});

const card = (overrides: Partial<NotificationCard> = {}): NotificationCard => ({
  id: "card-1",
  label: "Banco 0000",
  isActive: true,
  isExpired: false,
  credit: { debtCents: 50_000, limitCents: 100_000, overLimit: false },
  ...overrides,
});

describe("card notifications", () => {
  test("an active expired card is critical", () => {
    const [notification] = buildCardNotifications("2026-12-15", [card({ isExpired: true })]);
    expect(notification).toMatchObject({
      id: "card.expired:card-1",
      module: "obligations",
      severity: "critical",
      on: "2026-12-15",
      entityType: "card",
      params: { label: "Banco 0000" },
      action: { type: "open_card", cardId: "card-1" },
    });
  });

  test("an inactive expired card is silent", () => {
    expect(
      buildCardNotifications("2026-12-15", [card({ isExpired: true, isActive: false })]),
    ).toEqual([]);
  });

  test("debt above the limit warns with debt and limit", () => {
    const [notification] = buildCardNotifications("2026-12-15", [
      card({ credit: { debtCents: 120_000, limitCents: 100_000, overLimit: true } }),
    ]);
    expect(notification).toMatchObject({
      id: "card.overLimit:card-1",
      severity: "warning",
      params: { label: "Banco 0000", debtCents: 120_000, limitCents: 100_000 },
    });
  });

  test("debt equal to the limit, a missing limit and debit cards are silent", () => {
    expect(buildCardNotifications("2026-12-15", [card()])).toEqual([]);
    expect(
      buildCardNotifications("2026-12-15", [
        card({ credit: { debtCents: 5, limitCents: null, overLimit: false } }),
        card({ id: "debit", credit: null }),
      ]),
    ).toEqual([]);
  });
});

describe("proposal notifications", () => {
  test("each pending proposal gets an info notification with a review action", () => {
    expect(
      buildProposalNotifications([
        { id: "prop-1", summary: "Coffee", createdAt: "2026-12-14T17:00:00.000Z" },
      ]),
    ).toEqual([
      {
        id: "proposal.pending:prop-1",
        module: "proposals",
        kind: "proposal.pending",
        severity: "info",
        on: "2026-12-14",
        entityType: "proposal",
        entityId: "prop-1",
        params: { summary: "Coffee" },
        action: { type: "review_proposal", proposalId: "prop-1" },
      },
    ]);
  });
});
