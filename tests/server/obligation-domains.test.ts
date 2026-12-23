import { afterEach, describe, expect, test } from "bun:test";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

let env: TestEnv | null = null;

afterEach(() => {
  env?.cleanup();
  env = null;
});

type App = ReturnType<typeof createTestApp>;

async function send(app: App, method: string, url: string, body?: unknown) {
  const res = await app.request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

interface CardBody {
  id: string;
  kind: "credit" | "debit";
  label: string;
  description: string;
  last4: string | null;
  network: string | null;
  accountId: string;
  isActive: boolean;
  credit: {
    closingDay: number | null;
    dueDay: number | null;
    monthlyInterestBps: number | null;
    debtCents: number;
    limitCents: number | null;
    overLimit: boolean;
  } | null;
}

interface SubscriptionBody {
  id: string;
  templateId: string;
  name: string;
  expectedCents: number;
  cardId: string | null;
  accountId: string;
  isActive: boolean;
}

interface TemplateBody {
  id: string;
  type: string;
  accountId: string;
  counterpartyAccountId: string | null;
  obligationTypeId: string;
  cardId: string | null;
}

const NEW_CREDIT_CARD = {
  kind: "credit",
  description: "Mastercard Global",
  bank: "Banco General",
  network: "mastercard",
  last4: "5100",
  holderName: "Ana Pérez",
  expiryMonth: 8,
  expiryYear: 2029,
  closingDay: 20,
  dueDay: 5,
  monthlyInterestBps: 180,
  openingDebtCents: 12500,
};

const NEW_SUBSCRIPTION = {
  name: "Music streaming",
  expectedCents: 1099,
  cadence: "monthly",
  assignedCycle: "Q15",
  dueDay: 20,
  validFrom: "2026-12-01",
};

describe("cards", () => {
  test("seeded credit card is listed with its cycle data", async () => {
    env = createTestEnv();
    const res = await send(createTestApp(env), "GET", "/api/cards");
    expect(res.status).toBe(200);
    const items = res.body.items as CardBody[];
    const seeded = items.find((card) => card.id === "card-acc-credit");
    expect(seeded?.kind).toBe("credit");
    expect(seeded?.accountId).toBe("acc-credit");
    expect(seeded?.credit?.dueDay).toBe(15);
    expect(seeded?.credit?.closingDay).toBe(17);
  });

  test("creating a credit card opens its own debt account", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const created = await send(app, "POST", "/api/cards", NEW_CREDIT_CARD);
    expect(created.status).toBe(201);
    const card = created.body.item as CardBody;
    expect(card.kind).toBe("credit");
    expect(card.last4).toBe("5100");
    expect(card.credit).toEqual({
      closingDay: 20,
      dueDay: 5,
      monthlyInterestBps: 180,
      debtCents: 12500,
      limitCents: null,
      overLimit: false,
    });

    const accounts = (await send(app, "GET", "/api/accounts")).body.items as Array<{
      id: string;
      type: string;
      name: string;
      balanceCents: number;
    }>;
    const debtAccount = accounts.find((account) => account.id === card.accountId);
    expect(debtAccount).toMatchObject({
      type: "CreditCard",
      name: "Banco General •••• 5100",
      balanceCents: -12500,
    });
  });

  test("a debit card must point at a checking or savings account", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const debit = await send(app, "POST", "/api/cards", {
      kind: "debit",
      bank: "Banco General",
      description: "Clave",
      last4: "1234",
      accountId: "acc-checking",
    });
    expect(debit.status).toBe(201);
    expect((debit.body.item as CardBody).credit).toBeNull();

    const onCredit = await send(app, "POST", "/api/cards", {
      kind: "debit",
      bank: "Banco General",
      last4: "9999",
      accountId: "acc-credit",
    });
    expect(onCredit.status).toBe(400);
    expect(onCredit.body.error).toBe("DEBIT_CARD_ACCOUNT_INVALID");
  });

  test("card number must be exactly four digits and never a full PAN", async () => {
    env = createTestEnv();
    const res = await send(createTestApp(env), "POST", "/api/cards", {
      ...NEW_CREDIT_CARD,
      last4: "4111111111111111",
    });
    expect(res.status).toBe(400);
  });

  test("editing a credit card updates its cycle and keeps the account name in sync", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const card = (await send(app, "POST", "/api/cards", NEW_CREDIT_CARD)).body.item as CardBody;
    const updated = await send(app, "PATCH", `/api/cards/${card.id}`, {
      description: "Mastercard Black",
      last4: "5101",
      dueDay: 7,
      isActive: false,
    });
    expect(updated.status).toBe(200);
    expect(updated.body.item).toMatchObject({
      description: "Mastercard Black",
      label: "Banco General •••• 5101",
      isActive: false,
    });
    expect((updated.body.item as CardBody).credit?.dueDay).toBe(7);
    const accounts = (await send(app, "GET", "/api/accounts")).body.items as Array<{
      id: string;
      name: string;
    }>;
    expect(accounts.find((account) => account.id === card.accountId)?.name).toBe(
      "Banco General •••• 5101",
    );

    const missing = await send(app, "PATCH", "/api/cards/card-missing", { description: "x" });
    expect(missing.status).toBe(404);
  });
});

describe("card and debt account stay in sync", () => {
  test("editing the credit account updates its card", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const card = (await send(app, "POST", "/api/cards", NEW_CREDIT_CARD)).body.item as CardBody;
    const patched = await send(app, "PATCH", `/api/accounts/${card.accountId}`, {
      name: "Renamed card",
      accountNumber: "2222",
      bank: "Other bank",
    });
    expect(patched.status).toBe(200);
    const cards = (await send(app, "GET", "/api/cards")).body.items as Array<
      CardBody & { bank: string | null }
    >;
    expect(cards.find((item) => item.id === card.id)).toMatchObject({
      description: "Mastercard Global",
      label: "Other bank •••• 2222",
      last4: "2222",
      bank: "Other bank",
    });
  });
  test("a long number on a credit account only gives its card the last four digits", async () => {
    env = createTestEnv();
    env.handle.sqlite.run("UPDATE accounts SET account_number = '12345' WHERE id = 'acc-credit'");
    const app = createTestApp(env);
    const patched = await send(app, "PATCH", "/api/accounts/acc-credit", { name: "Legacy" });
    expect(patched.status).toBe(200);
    const cards = (await send(app, "GET", "/api/cards")).body.items as CardBody[];
    expect(cards.find((item) => item.id === "card-acc-credit")).toMatchObject({
      description: "Credit Card",
      last4: "2345",
    });
  });
});

describe("subscriptions", () => {
  test("seeded subscription template is listed", async () => {
    env = createTestEnv();
    const items = (await send(createTestApp(env), "GET", "/api/subscriptions")).body
      .items as SubscriptionBody[];
    expect(items.map((item) => item.templateId)).toContain("tpl-ai-subscription");
  });

  test("a subscription charged to a credit card is an expense on the card account", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const card = (await send(app, "POST", "/api/cards", NEW_CREDIT_CARD)).body.item as CardBody;
    const created = await send(app, "POST", "/api/subscriptions", {
      ...NEW_SUBSCRIPTION,
      cardId: card.id,
    });
    expect(created.status).toBe(201);
    const subscription = created.body.item as SubscriptionBody;
    expect(subscription).toMatchObject({
      name: "Music streaming",
      expectedCents: 1099,
      cardId: card.id,
      accountId: card.accountId,
      isActive: true,
    });

    const templates = (await send(app, "GET", "/api/templates")).body.items as TemplateBody[];
    expect(templates.find((tpl) => tpl.id === subscription.templateId)).toMatchObject({
      type: "RealExpense",
      accountId: card.accountId,
      obligationTypeId: "type-subscriptions",
      cardId: card.id,
    });

    const withoutAccount = await send(app, "PATCH", `/api/subscriptions/${subscription.id}`, {
      cardId: null,
    });
    expect(withoutAccount.status).toBe(400);
    expect(withoutAccount.body.error).toBe("SUBSCRIPTION_ACCOUNT_REQUIRED");

    const moved = await send(app, "PATCH", `/api/subscriptions/${subscription.id}`, {
      cardId: null,
      accountId: "acc-checking",
      expectedCents: 1299,
    });
    expect(moved.status).toBe(200);
    expect(moved.body.item).toMatchObject({
      cardId: null,
      accountId: "acc-checking",
      expectedCents: 1299,
    });
  });
});

describe("card obligations and transaction links", () => {
  test("a card payment obligation transfers from checking to the card account", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const card = (await send(app, "POST", "/api/cards", NEW_CREDIT_CARD)).body.item as CardBody;
    const created = await send(app, "POST", "/api/templates", {
      name: "Mastercard payment",
      type: "RealExpense",
      category: "Debt",
      expectedCents: 20000,
      assignedCycle: "Q30",
      dueDay: 5,
      obligationTypeId: "type-cards",
      cardId: card.id,
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      type: "Transfer",
      accountId: "acc-checking",
      counterpartyAccountId: card.accountId,
      cardId: card.id,
    });
  });

  test("paying a subscription links the transaction to type, card and subscription", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const card = (await send(app, "POST", "/api/cards", NEW_CREDIT_CARD)).body.item as CardBody;
    const subscription = (
      await send(app, "POST", "/api/subscriptions", { ...NEW_SUBSCRIPTION, cardId: card.id })
    ).body.item as SubscriptionBody;

    const dashboard = (
      await send(app, "GET", "/api/dashboard?today=2026-12-10&payCycleId=2026-12-Q15")
    ).body as { obligations: Array<{ id: string; templateId: string }> };
    const obligation = dashboard.obligations.find(
      (item) => item.templateId === subscription.templateId,
    );
    expect(obligation).toBeDefined();
    const paid = await send(app, "POST", `/api/obligations/${obligation?.id}/pay`, {
      actualCents: 1099,
      paidOn: "2026-12-10",
      accountId: card.accountId,
    });
    expect(paid.status).toBe(200);

    const bySubscription = (
      await send(app, "GET", `/api/transactions?subscriptionId=${subscription.id}`)
    ).body as { total: number; items: Array<Record<string, unknown>> };
    expect(bySubscription.total).toBe(1);
    expect(bySubscription.items[0]).toMatchObject({
      accountId: card.accountId,
      obligationTypeId: "type-subscriptions",
      cardId: card.id,
      subscriptionId: subscription.id,
    });

    const byCard = (await send(app, "GET", `/api/transactions?cardId=${card.id}`)).body as {
      total: number;
    };
    expect(byCard.total).toBe(1);
    const byType = (await send(app, "GET", "/api/transactions?obligationTypeId=type-subscriptions"))
      .body as { total: number };
    expect(byType.total).toBe(1);
  });

  test("a manual purchase on a credit card account is tagged with that card", async () => {
    env = createTestEnv();
    const app = createTestApp(env);
    const created = await send(app, "POST", "/api/transactions", {
      accountId: "acc-credit",
      type: "RealExpense",
      amountCents: 4500,
      category: "Groceries",
      description: "Market",
      occurredOn: "2026-12-12",
    });
    expect(created.status).toBe(201);
    const byCard = (await send(app, "GET", "/api/transactions?cardId=card-acc-credit")).body as {
      items: Array<Record<string, unknown>>;
    };
    expect(byCard.items[0]).toMatchObject({
      description: "Market",
      cardId: "card-acc-credit",
      obligationTypeId: "type-cards",
      subscriptionId: null,
    });

    const cash = await send(app, "POST", "/api/transactions", {
      accountId: "acc-checking",
      type: "RealExpense",
      amountCents: 800,
      category: "Groceries",
      description: "Bakery",
      occurredOn: "2026-12-12",
    });
    expect(cash.status).toBe(201);
    const unfiltered = (await send(app, "GET", "/api/transactions?q=Bakery")).body as {
      items: Array<Record<string, unknown>>;
    };
    expect(unfiltered.items[0]).toMatchObject({
      cardId: null,
      obligationTypeId: null,
      subscriptionId: null,
    });
  });
});
