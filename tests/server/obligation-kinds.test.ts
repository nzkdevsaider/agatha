import { afterEach, describe, expect, test } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import { auditEvents, subscriptions, transactions } from "../../src/db/schema";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

let env: TestEnv | null = null;

afterEach(() => {
  env?.cleanup();
  env = null;
});

type App = ReturnType<typeof createTestApp>;

const TODAY = "2026-12-21";

async function send(app: App, method: string, url: string, body?: unknown) {
  const res = await app.request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

function setup() {
  env = createTestEnv();
  return createTestApp(env);
}

interface TemplateBody {
  id: string;
  type: string;
  accountId: string;
  counterpartyAccountId: string | null;
  obligationTypeId: string;
  cardId: string | null;
}

const WATER_TEMPLATE = {
  name: "Water bill",
  type: "RealExpense",
  category: "Utilities",
  expectedCents: 2500,
  assignedCycle: "Q15",
  dueDay: 18,
  cadence: "monthly",
  validFrom: "2026-01-01",
};

async function createWaterTemplate(app: App) {
  const created = await send(app, "POST", "/api/templates", WATER_TEMPLATE);
  expect(created.status).toBe(201);
  return created.body as unknown as TemplateBody;
}

async function payObligation(
  app: App,
  templateId: string,
  payCycleId: string,
  extra: Record<string, unknown> = {},
) {
  const dashboard = await send(
    app,
    "GET",
    `/api/dashboard?today=${TODAY}&payCycleId=${payCycleId}`,
  );
  const obligation = (dashboard.body.obligations as Array<{ id: string; templateId: string }>).find(
    (item) => item.templateId === templateId,
  );
  if (!obligation) throw new Error(`Missing obligation ${templateId} in ${payCycleId}`);
  const paid = await send(app, "POST", `/api/obligations/${obligation.id}/pay`, {
    actualCents: 2500,
    paidOn: "2026-12-10",
    accountId: "acc-checking",
    ...extra,
  });
  expect(paid.status).toBe(200);
  const refreshed = await send(
    app,
    "GET",
    `/api/dashboard?today=${TODAY}&payCycleId=${payCycleId}`,
  );
  const row = (
    refreshed.body.obligations as Array<{ templateId: string; transactionId: string | null }>
  ).find((item) => item.templateId === templateId);
  return row?.transactionId as string;
}

function ledgerTotals() {
  const rows = env?.handle.db.select().from(transactions).all() ?? [];
  return {
    count: rows.length,
    sum: rows.reduce((total, row) => total + row.amountCents, 0),
    fingerprint: rows
      .map((row) => `${row.id}|${row.accountId}|${row.amountCents}|${row.occurredOn}`)
      .sort(),
  };
}

function linksOf(transactionIds: string[]) {
  return (
    env?.handle.db
      .select({
        id: transactions.id,
        obligationTypeId: transactions.obligationTypeId,
        cardId: transactions.cardId,
        subscriptionId: transactions.subscriptionId,
      })
      .from(transactions)
      .where(inArray(transactions.id, transactionIds))
      .all() ?? []
  );
}

function transferGroupOf(transactionId: string) {
  const row = env?.handle.db
    .select()
    .from(transactions)
    .where(eq(transactions.id, transactionId))
    .get();
  return (
    env?.handle.db
      .select()
      .from(transactions)
      .where(eq(transactions.transferGroupId, row?.transferGroupId as string))
      .all() ?? []
  );
}

describe("bank accounts obligations", () => {
  test("the bank accounts type exists and the seed uses it", async () => {
    const app = setup();
    const types = (await send(app, "GET", "/api/obligation-types")).body.items as Array<{
      id: string;
      handlerKind: string;
    }>;
    expect(types.find((type) => type.id === "type-accounts")?.handlerKind).toBe("account");

    const templates = (await send(app, "GET", "/api/templates")).body.items as TemplateBody[];
    const typeOf = (id: string) => templates.find((tpl) => tpl.id === id)?.obligationTypeId;
    expect(typeOf("tpl-savings-q15")).toBe("type-accounts");
    expect(typeOf("tpl-savings-q30")).toBe("type-accounts");
    expect(typeOf("tpl-smartfit")).toBe("type-subscriptions");
    expect(typeOf("tpl-cc-q15")).toBe("type-cards");
    expect(typeOf("tpl-electricity")).toBe("type-services");

    const subscriptionList = (await send(app, "GET", "/api/subscriptions")).body.items as Array<{
      templateId: string;
    }>;
    expect(subscriptionList.map((item) => item.templateId)).toContain("tpl-smartfit");
  });

  test("a bank accounts obligation is a transfer from the pay-from account to the destination", async () => {
    const app = setup();
    const created = await send(app, "POST", "/api/templates", {
      name: "Emergency fund",
      type: "RealExpense",
      category: "Savings",
      expectedCents: 5000,
      assignedCycle: "Q15",
      dueDay: 20,
      obligationTypeId: "type-accounts",
      accountId: "acc-checking",
      counterpartyAccountId: "acc-savings",
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      type: "Transfer",
      accountId: "acc-checking",
      counterpartyAccountId: "acc-savings",
      obligationTypeId: "type-accounts",
      cardId: null,
    });
  });

  test("the destination is required, must differ from the source and must be checking or savings", async () => {
    const app = setup();
    const base = {
      name: "Emergency fund",
      type: "Transfer",
      category: "Savings",
      expectedCents: 5000,
      assignedCycle: "Q15",
      dueDay: 20,
      obligationTypeId: "type-accounts",
      accountId: "acc-checking",
    };
    const missing = await send(app, "POST", "/api/templates", base);
    expect(missing.status).toBe(400);
    expect(missing.body.error).toBe("ACCOUNT_COUNTERPARTY_REQUIRED");

    const same = await send(app, "POST", "/api/templates", {
      ...base,
      counterpartyAccountId: "acc-checking",
    });
    expect(same.status).toBe(400);
    expect(same.body.error).toBe("ACCOUNT_COUNTERPARTY_INVALID");

    const creditCard = await send(app, "POST", "/api/templates", {
      ...base,
      counterpartyAccountId: "acc-credit",
    });
    expect(creditCard.status).toBe(400);
    expect(creditCard.body.error).toBe("ACCOUNT_COUNTERPARTY_INVALID");

    const savings = await send(app, "PATCH", "/api/templates/tpl-savings-q15", {
      counterpartyAccountId: "acc-credit",
    });
    expect(savings.status).toBe(400);
    expect(savings.body.error).toBe("ACCOUNT_COUNTERPARTY_INVALID");
  });
});

describe("changing an obligation's type", () => {
  test("re-links the history through subscriptions, bank accounts and cards without re-posting", async () => {
    const app = setup();
    const water = await createWaterTemplate(app);
    const firstTx = await payObligation(app, water.id, "2026-12-Q15");
    const totalsBefore = ledgerTotals();
    expect(linksOf([firstTx])[0]).toMatchObject({
      obligationTypeId: "type-services",
      cardId: null,
      subscriptionId: null,
    });

    const toSubscription = await send(app, "PATCH", `/api/templates/${water.id}/type`, {
      obligationTypeId: "type-subscriptions",
    });
    expect(toSubscription.status).toBe(200);
    expect(toSubscription.body).toMatchObject({
      id: water.id,
      obligationTypeId: "type-subscriptions",
    });
    const wrapper = env?.handle.db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.recurringTemplateId, water.id))
      .get();
    expect(wrapper).toBeDefined();
    expect(linksOf([firstTx])[0]).toMatchObject({
      obligationTypeId: "type-subscriptions",
      subscriptionId: wrapper?.id,
    });
    const listed = (await send(app, "GET", "/api/subscriptions")).body.items as Array<{
      templateId: string;
    }>;
    expect(listed.map((item) => item.templateId)).toContain(water.id);
    expect(ledgerTotals()).toEqual(totalsBefore);

    const toAccounts = await send(app, "PATCH", `/api/templates/${water.id}/type`, {
      obligationTypeId: "type-accounts",
      counterpartyAccountId: "acc-savings",
    });
    expect(toAccounts.status).toBe(200);
    expect(toAccounts.body).toMatchObject({
      type: "Transfer",
      accountId: "acc-checking",
      counterpartyAccountId: "acc-savings",
      obligationTypeId: "type-accounts",
      cardId: null,
    });
    expect(
      env?.handle.db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.recurringTemplateId, water.id))
        .all(),
    ).toEqual([]);
    expect(linksOf([firstTx])[0]).toMatchObject({
      obligationTypeId: "type-accounts",
      cardId: null,
      subscriptionId: null,
    });
    expect(ledgerTotals()).toEqual(totalsBefore);

    const transferTx = await payObligation(app, water.id, "2026-11-Q15", {
      paidOn: "2026-11-16",
      counterpartyAccountId: "acc-savings",
    });
    const transferLegs = transferGroupOf(transferTx);
    expect(transferLegs).toHaveLength(2);
    const legLinks = linksOf(transferLegs.map((leg) => leg.id));
    expect(legLinks).toHaveLength(2);
    for (const row of legLinks) {
      expect(row).toMatchObject({
        obligationTypeId: "type-accounts",
        cardId: null,
        subscriptionId: null,
      });
    }
    const totalsWithTransfer = ledgerTotals();

    const cardId = (
      (await send(app, "GET", "/api/cards")).body.items as Array<{
        id: string;
        kind: string;
        accountId: string;
      }>
    ).find((card) => card.kind === "credit") as { id: string; accountId: string };
    const toCards = await send(app, "PATCH", `/api/templates/${water.id}/type`, {
      obligationTypeId: "type-cards",
      cardId: cardId.id,
    });
    expect(toCards.status).toBe(200);
    expect(toCards.body).toMatchObject({
      type: "Transfer",
      accountId: "acc-checking",
      counterpartyAccountId: cardId.accountId,
      obligationTypeId: "type-cards",
      cardId: cardId.id,
    });
    const retagged = linksOf([firstTx, ...transferLegs.map((leg) => leg.id)]);
    expect(retagged).toHaveLength(3);
    for (const row of retagged) {
      expect(row).toMatchObject({
        obligationTypeId: "type-cards",
        cardId: cardId.id,
        subscriptionId: null,
      });
    }
    expect(ledgerTotals()).toEqual(totalsWithTransfer);

    const toServices = await send(app, "PATCH", `/api/templates/${water.id}/type`, {
      obligationTypeId: "type-services",
    });
    expect(toServices.status).toBe(200);
    expect(toServices.body).toMatchObject({ obligationTypeId: "type-services", cardId: null });
    for (const row of linksOf([firstTx, ...transferLegs.map((leg) => leg.id)])) {
      expect(row).toMatchObject({
        obligationTypeId: "type-services",
        cardId: null,
        subscriptionId: null,
      });
    }
  });

  test("does not touch the history of other obligations or manual movements", async () => {
    const app = setup();
    const water = await createWaterTemplate(app);
    const waterTx = await payObligation(app, water.id, "2026-12-Q15");
    const otherTx = await payObligation(app, "tpl-internet", "2026-12-Q15");
    const otherBefore = linksOf([otherTx]);

    await send(app, "PATCH", `/api/templates/${water.id}/type`, {
      obligationTypeId: "type-subscriptions",
    });

    expect(linksOf([otherTx])).toEqual(otherBefore);
    expect(linksOf([waterTx])[0]?.obligationTypeId).toBe("type-subscriptions");
  });

  test("writes one audit row per change, by the UI actor", async () => {
    const app = setup();
    const water = await createWaterTemplate(app);
    await send(app, "PATCH", `/api/templates/${water.id}/type`, {
      obligationTypeId: "type-subscriptions",
    });
    await send(app, "PATCH", `/api/templates/${water.id}/type`, {
      obligationTypeId: "type-accounts",
      counterpartyAccountId: "acc-savings",
    });
    const rows = env?.handle.db
      .select()
      .from(auditEvents)
      .where(
        and(eq(auditEvents.action, "template:change_type"), eq(auditEvents.entityId, water.id)),
      )
      .all();
    expect(rows).toHaveLength(2);
    for (const row of rows ?? []) {
      expect(row).toMatchObject({ actor: "user:ui", entityType: "template", outcome: "ok" });
    }
    expect(JSON.parse(rows?.[1]?.detailsJson ?? "{}")).toMatchObject({
      from: "type-subscriptions",
      to: "type-accounts",
    });
  });

  test("each target type demands its own link", async () => {
    const app = setup();
    const water = await createWaterTemplate(app);
    const noCard = await send(app, "PATCH", `/api/templates/${water.id}/type`, {
      obligationTypeId: "type-cards",
    });
    expect(noCard.status).toBe(400);
    expect(noCard.body.error).toBe("CARD_REQUIRED");

    const noDestination = await send(app, "PATCH", `/api/templates/${water.id}/type`, {
      obligationTypeId: "type-accounts",
    });
    expect(noDestination.status).toBe(400);
    expect(noDestination.body.error).toBe("ACCOUNT_COUNTERPARTY_REQUIRED");

    const unknownType = await send(app, "PATCH", `/api/templates/${water.id}/type`, {
      obligationTypeId: "type-nope",
    });
    expect(unknownType.status).toBe(404);

    const unknownTemplate = await send(app, "PATCH", "/api/templates/tpl-nope/type", {
      obligationTypeId: "type-services",
    });
    expect(unknownTemplate.status).toBe(404);

    const unchanged = (await send(app, "GET", "/api/templates")).body.items as TemplateBody[];
    expect(unchanged.find((tpl) => tpl.id === water.id)?.obligationTypeId).toBe("type-services");
    expect(
      env?.handle.db
        .select()
        .from(auditEvents)
        .where(eq(auditEvents.action, "template:change_type"))
        .all(),
    ).toEqual([]);
  });

  test("a seeded cards obligation becomes a bank accounts obligation", async () => {
    const app = setup();
    const moved = await send(app, "PATCH", "/api/templates/tpl-cc-q15/type", {
      obligationTypeId: "type-accounts",
      counterpartyAccountId: "acc-savings",
    });
    expect(moved.status).toBe(200);
    expect(moved.body).toMatchObject({
      type: "Transfer",
      counterpartyAccountId: "acc-savings",
      obligationTypeId: "type-accounts",
      cardId: null,
    });
  });

  test("a transfer obligation moved to services becomes a plain expense", async () => {
    const app = setup();
    for (const id of ["tpl-cc-q15", "tpl-savings-q15"]) {
      const moved = await send(app, "PATCH", `/api/templates/${id}/type`, {
        obligationTypeId: "type-services",
      });
      expect(moved.status).toBe(200);
      expect(moved.body).toMatchObject({
        type: "RealExpense",
        counterpartyAccountId: null,
        obligationTypeId: "type-services",
        cardId: null,
      });
    }
  });
});

describe("due days by cycle", () => {
  const template = (overrides: Record<string, unknown>) => ({ ...WATER_TEMPLATE, ...overrides });

  test("a template only accepts a due day inside its cycle's range", async () => {
    const app = setup();
    const q30Middle = await send(
      app,
      "POST",
      "/api/templates",
      template({ assignedCycle: "Q30", dueDay: 15 }),
    );
    expect(q30Middle.status).toBe(400);
    expect(q30Middle.body.error).toBe("DUE_DAY_OUT_OF_CYCLE");

    const q15Early = await send(
      app,
      "POST",
      "/api/templates",
      template({ assignedCycle: "Q15", dueDay: 14 }),
    );
    expect(q15Early.status).toBe(400);
    expect(q15Early.body.error).toBe("DUE_DAY_OUT_OF_CYCLE");

    for (const [assignedCycle, dueDay] of [
      ["Q15", 15],
      ["Q15", 31],
      ["Q30", 30],
      ["Q30", 31],
      ["Q30", 1],
      ["Q30", 14],
    ] as const) {
      const ok = await send(app, "POST", "/api/templates", template({ assignedCycle, dueDay }));
      expect(ok.status).toBe(201);
    }
  });

  test("an update is checked against the merged cycle and day", async () => {
    const app = setup();
    const water = await createWaterTemplate(app);

    const earlyDay = await send(app, "PATCH", `/api/templates/${water.id}`, { dueDay: 10 });
    expect(earlyDay.status).toBe(400);
    expect(earlyDay.body.error).toBe("DUE_DAY_OUT_OF_CYCLE");

    const cycleOnly = await send(app, "PATCH", `/api/templates/${water.id}`, {
      assignedCycle: "Q30",
    });
    expect(cycleOnly.status).toBe(400);
    expect(cycleOnly.body.error).toBe("DUE_DAY_OUT_OF_CYCLE");

    const both = await send(app, "PATCH", `/api/templates/${water.id}`, {
      assignedCycle: "Q30",
      dueDay: 5,
    });
    expect(both.status).toBe(200);
    expect(both.body).toMatchObject({ assignedCycle: "Q30", dueDay: 5 });

    const unrelated = await send(app, "PATCH", `/api/templates/${water.id}`, {
      expectedCents: 2600,
    });
    expect(unrelated.status).toBe(200);
  });

  test("subscriptions follow the same range on create and update", async () => {
    const app = setup();
    const subscription = {
      name: "Music streaming",
      expectedCents: 1099,
      cadence: "monthly",
      assignedCycle: "Q30",
      dueDay: 20,
      validFrom: "2026-12-01",
    };
    const rejected = await send(app, "POST", "/api/subscriptions", subscription);
    expect(rejected.status).toBe(400);
    expect(rejected.body.error).toBe("DUE_DAY_OUT_OF_CYCLE");

    const created = await send(app, "POST", "/api/subscriptions", { ...subscription, dueDay: 3 });
    expect(created.status).toBe(201);
    const id = (created.body.item as { id: string }).id;

    const moved = await send(app, "PATCH", `/api/subscriptions/${id}`, { assignedCycle: "Q15" });
    expect(moved.status).toBe(400);
    expect(moved.body.error).toBe("DUE_DAY_OUT_OF_CYCLE");

    const day = await send(app, "PATCH", `/api/subscriptions/${id}`, { dueDay: 22 });
    expect(day.status).toBe(400);
    expect(day.body.error).toBe("DUE_DAY_OUT_OF_CYCLE");

    const both = await send(app, "PATCH", `/api/subscriptions/${id}`, {
      assignedCycle: "Q15",
      dueDay: 22,
    });
    expect(both.status).toBe(200);
  });
});
