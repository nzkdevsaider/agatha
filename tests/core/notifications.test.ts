import { describe, expect, test } from "bun:test";
import type { CivilDate } from "../../src/core/calendar";
import {
  type NotificationCard,
  type NotificationObligation,
  buildCardNotifications,
  buildObligationNotifications,
  buildProposalNotifications,
  renderNotification,
} from "../../src/core/notifications";

const obligation = (overrides: Partial<NotificationObligation> = {}): NotificationObligation => ({
  id: "ob-1",
  name: "Smart Fit",
  dueDate: "2026-12-20",
  maxGraceDays: 0,
  ...overrides,
});

const planOn = (today: CivilDate, value = obligation(), prepareLeadDays = 3) =>
  buildObligationNotifications({
    today,
    prepareLeadDays,
    expiringLeadDays: 1,
    obligations: [value],
    tentativeMovements: [],
  }).map((draft) => [draft.kind, draft.scheduledFor.slice(0, 10)]);

describe("obligation notifications", () => {
  test("schedules the reminder ahead of the due date and the overdue one after it", () => {
    expect(planOn("2026-12-10")).toEqual([
      ["obligation.prepare", "2026-12-17"],
      ["obligation.overdue", "2026-12-21"],
    ]);
    expect(planOn("2026-12-10", obligation(), 1)[0]).toEqual(["obligation.prepare", "2026-12-19"]);
  });

  test("stops planning the reminder on the due date", () => {
    expect(planOn("2026-12-20")).toEqual([["obligation.overdue", "2026-12-21"]]);
  });

  test("plans the grace period warning and moves overdue after it", () => {
    expect(planOn("2026-12-20", obligation({ maxGraceDays: 3 }))).toEqual([
      ["obligation.expiring", "2026-12-22"],
      ["obligation.overdue", "2026-12-24"],
    ]);
    expect(planOn("2026-12-24", obligation({ maxGraceDays: 3 }))).toEqual([
      ["obligation.overdue", "2026-12-24"],
    ]);
  });

  test("delivers at 08:00 Panama time", () => {
    const [draft] = buildObligationNotifications({
      today: "2026-12-10",
      prepareLeadDays: 3,
      expiringLeadDays: 1,
      obligations: [obligation()],
      tentativeMovements: [],
    });
    expect(draft).toMatchObject({
      key: "obligation.prepare:ob-1",
      module: "obligations",
      entityType: "obligation",
      entityId: "ob-1",
      scheduledFor: "2026-12-17T13:00:00.000Z",
      params: { name: "Smart Fit", date: "2026-12-20" },
      actions: [],
    });
  });

  test("a tentative movement can be paid or dismissed", () => {
    const [, draft] = buildObligationNotifications({
      today: "2026-12-20",
      prepareLeadDays: 3,
      expiringLeadDays: 1,
      obligations: [obligation()],
      tentativeMovements: [
        {
          obligationId: "ob-1",
          name: "Smart Fit",
          dueDate: "2026-12-20",
          category: "Health",
          expectedCents: 2500,
          accountName: "Checking",
          preview: { beforeBalanceCents: 10_000, afterBalanceCents: 7500 },
        },
      ],
    });
    expect(draft?.kind).toBe("obligation.tentative");
    expect(draft?.actions.map((action) => [action.id, action.confirm ?? false])).toEqual([
      ["pay", false],
      ["dismiss", true],
    ]);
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
  test("warns about expired and over-limit cards with a link to the cards", () => {
    const drafts = buildCardNotifications("2026-12-15", [
      card({
        isExpired: true,
        credit: { debtCents: 120_000, limitCents: 100_000, overLimit: true },
      }),
    ]);
    expect(drafts.map((draft) => [draft.key, draft.severity])).toEqual([
      ["card.expired:card-1", "critical"],
      ["card.overLimit:card-1", "warning"],
    ]);
    expect(drafts[0]?.actions).toEqual([{ id: "open", variant: "outline", href: "#/cards" }]);
  });

  test("inactive, healthy and debit cards are silent", () => {
    expect(
      buildCardNotifications("2026-12-15", [
        card({ isExpired: true, isActive: false }),
        card(),
        card({ id: "debit", credit: null }),
      ]),
    ).toEqual([]);
  });
});

describe("proposal notifications", () => {
  test("shows the movement, its balance change and approve or reject", () => {
    const [draft] = buildProposalNotifications(
      [
        {
          id: "prop-1",
          summary: "Coffee",
          source: "ai",
          createdAt: "2026-12-14T17:00:00.000Z",
          payload: {
            action: "create_transaction",
            data: {
              accountId: "acc",
              type: "RealExpense",
              amountCents: 500,
              category: "Food",
              description: "Coffee",
              occurredOn: "2026-12-14",
              receiptId: "rec-1",
            },
          },
          preview: {
            isStale: false,
            beforeBalances: { acc: 1000 },
            afterBalances: { acc: 500 },
            deltaBalances: { acc: -500 },
          },
        },
      ],
      () => "Checking",
    );
    expect(draft).toMatchObject({
      key: "proposal.pending:prop-1",
      scheduledFor: "2026-12-14T17:00:00.000Z",
      thumbnailUrl: "/api/receipts/rec-1",
      actions: [{ id: "approve" }, { id: "reject", confirm: true }],
    });
    expect(draft?.fields.at(-1)).toEqual({
      label: "Checking",
      values: [
        { format: "money", value: 1000 },
        { format: "money", value: 500 },
      ],
      separator: " → ",
    });
  });
});

describe("rendering", () => {
  test("formats money and dates and escapes user text in the markdown", () => {
    const rendered = renderNotification(
      {
        kind: "card.overLimit",
        params: { label: "Visa [x](http://evil)", debtCents: 100 },
        fields: [
          { labelKey: "notifications.field.date", values: [{ format: "date", value: "d" }] },
        ],
        actions: [{ id: "open", href: "#/cards" }],
      },
      {
        t: (key, vars) =>
          key.endsWith(".body") ? `${vars?.label} owes ${vars?.debt}` : `${key}|${vars?.label}`,
        money: (amount) => `$${amount}`,
        date: () => "DATE",
      },
    );
    expect(rendered.title).toBe("notifications.kind.card.overLimit.title|Visa [x](http://evil)");
    expect(rendered.description).toBe(
      "Visa \\[x\\](http://evil) owes $100\n\n- **notifications.field.date|undefined:** DATE",
    );
    expect(rendered.actions).toEqual([
      { id: "open", href: "#/cards", label: "notifications.action.open|undefined" },
    ]);
  });
});
