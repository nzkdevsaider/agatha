import { afterEach, describe, expect, test } from "bun:test";
import { NO_BANK_FILTER } from "../../src/core/schemas";
import { DEFAULT_SEED_CONFIG, seedAgathaDb } from "../../src/db/seed";
import { AuditService } from "../../src/services/audit-service";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

let env: TestEnv | undefined;

afterEach(() => {
  env?.cleanup();
  env = undefined;
});

interface BankView {
  id: string;
  name: string;
  isActive: boolean;
  usageCount: number;
}

function setup() {
  env = createTestEnv();
  const app = createTestApp(env);
  const send = (method: string, url: string, body?: unknown) =>
    app.request(url, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const list = async () =>
    ((await (await send("GET", "/api/banks")).json()) as { items: BankView[] }).items;
  const creditCard = (bank: string, last4: string) =>
    send("POST", "/api/cards", { kind: "credit", bank, last4 });
  return { env, send, list, creditCard };
}

describe("banks catalog", () => {
  test("seeding again does not bring back a renamed bank or category", async () => {
    const { env: current, send, list } = setup();
    const bank = (await list())[0];
    await send("PATCH", `/api/banks/${bank?.id}`, { name: "Banco General" });
    const categories = async () =>
      ((await (await send("GET", "/api/categories")).json()) as { items: BankView[] }).items;
    const household = (await categories()).find((category) => category.name === "Household");
    await send("PATCH", `/api/categories/${household?.id}`, { name: "Hogar" });
    seedAgathaDb(current.handle, DEFAULT_SEED_CONFIG);
    expect((await list()).map((item) => item.name)).toEqual(["Banco General"]);
    expect((await categories()).map((item) => item.name)).not.toContain("Household");
  });

  test("lists the seeded bank with the accounts and cards that use it", async () => {
    const { list } = setup();
    const banks = await list();
    expect(banks).toHaveLength(1);
    expect(banks[0]).toMatchObject({ name: "Panama Bank", isActive: true, usageCount: 3 });
  });

  test("creating an existing name ignoring case returns the existing bank", async () => {
    const { send, list } = setup();
    const before = await list();
    const res = await send("POST", "/api/banks", { name: "  panama bank " });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: before[0]?.id, name: "Panama Bank" });
    expect(await list()).toHaveLength(1);
  });

  test("creating a new name returns 201 and lists it", async () => {
    const { send, list } = setup();
    const res = await send("POST", "/api/banks", { name: "Banco General" });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      name: "Banco General",
      isActive: true,
      usageCount: 0,
    });
    expect((await list()).map((bank) => bank.name)).toContain("Banco General");
  });

  test("a blank name is rejected", async () => {
    const { send, list } = setup();
    expect((await send("POST", "/api/banks", { name: "   " })).status).toBe(400);
    expect(await list()).toHaveLength(1);
  });

  test("renaming cascades to accounts, cards and derived credit card names and is audited", async () => {
    const { env: current, send, list, creditCard } = setup();
    const created = await creditCard("Panama Bank", "1234");
    expect(created.status).toBe(201);
    const bank = (await list()).find((item) => item.name === "Panama Bank");
    expect(bank?.usageCount).toBe(5);

    const res = await send("PATCH", `/api/banks/${bank?.id}`, { name: "Banco Nacional" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: bank?.id, name: "Banco Nacional", usageCount: 5 });

    const accountBanks = current.handle.sqlite
      .query<{ bank: string | null }, []>("SELECT DISTINCT bank FROM accounts")
      .all()
      .map((row) => row.bank);
    expect(accountBanks).toContain("Banco Nacional");
    expect(accountBanks).not.toContain("Panama Bank");
    const cardBanks = current.handle.sqlite
      .query<{ bank: string | null }, []>("SELECT DISTINCT bank FROM cards")
      .all()
      .map((row) => row.bank);
    expect(cardBanks).toEqual(["Banco Nacional"]);

    const cards = (
      (await (await send("GET", "/api/cards")).json()) as {
        items: Array<{ last4: string; label: string; accountName: string }>;
      }
    ).items;
    const derived = cards.find((card) => card.last4 === "1234");
    expect(derived).toMatchObject({
      label: "Banco Nacional •••• 1234",
      accountName: "Banco Nacional •••• 1234",
    });
    const seededCredit = current.handle.sqlite
      .query<{ name: string }, []>("SELECT name FROM accounts WHERE id = 'acc-credit'")
      .get();
    expect(seededCredit?.name).toBe("Credit Card");

    const audit = new AuditService(current.handle, current.ledgerService).query({
      actionPrefix: "bank:rename",
    });
    expect(audit.items[0]).toMatchObject({ outcome: "ok", entityId: bank?.id });
  });

  test("renaming onto another existing name is a conflict", async () => {
    const { send, list } = setup();
    await send("POST", "/api/banks", { name: "Banco General" });
    const panama = (await list()).find((bank) => bank.name === "Panama Bank");
    const res = await send("PATCH", `/api/banks/${panama?.id}`, { name: "banco general" });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "BANK_NAME_TAKEN" });
  });

  test("a bank can be deactivated and activated again", async () => {
    const { send, list } = setup();
    const panama = (await list())[0];
    await send("PATCH", `/api/banks/${panama?.id}`, { isActive: false });
    expect((await list())[0]?.isActive).toBe(false);
    await send("PATCH", `/api/banks/${panama?.id}`, { isActive: true });
    expect((await list())[0]?.isActive).toBe(true);
  });

  test("patching an unknown bank is a 404", async () => {
    const { send } = setup();
    expect((await send("PATCH", "/api/banks/bank-missing", { isActive: false })).status).toBe(404);
  });
});

describe("banks on account and card writes", () => {
  test("creating a card with an unknown bank creates the bank", async () => {
    const { list, creditCard } = setup();
    expect((await creditCard("Banistmo", "4321")).status).toBe(201);
    expect(await list()).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "Banistmo", usageCount: 2 })]),
    );
  });

  test("a card created with another spelling of a known bank stores the catalog spelling", async () => {
    const { send, list } = setup();
    const res = await send("POST", "/api/cards", {
      kind: "debit",
      bank: " panama BANK ",
      last4: "5555",
      accountId: "acc-checking",
    });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { item: { bank: string } }).item.bank).toBe("Panama Bank");
    expect(await list()).toHaveLength(1);
  });

  test("updating a card to an unknown bank creates it", async () => {
    const { send, list } = setup();
    const created = await send("POST", "/api/cards", {
      kind: "debit",
      bank: "Panama Bank",
      last4: "5555",
      accountId: "acc-checking",
    });
    const id = ((await created.json()) as { item: { id: string } }).item.id;
    expect((await send("PATCH", `/api/cards/${id}`, { bank: "Global Bank" })).status).toBe(200);
    expect((await list()).map((bank) => bank.name)).toContain("Global Bank");
  });

  test("creating and updating an account with an unknown bank creates it", async () => {
    const { send, list } = setup();
    const created = await send("POST", "/api/accounts", {
      name: "Payroll",
      type: "Checking",
      bank: "Banco General",
    });
    expect(created.status).toBe(201);
    expect((await list()).map((bank) => bank.name)).toContain("Banco General");
    const id = ((await created.json()) as { id: string }).id;
    expect((await send("PATCH", `/api/accounts/${id}`, { bank: "Banistmo" })).status).toBe(200);
    expect((await list()).map((bank) => bank.name)).toContain("Banistmo");
  });

  test("an account without a bank creates no bank", async () => {
    const { send, list } = setup();
    await send("POST", "/api/accounts", { name: "Cash", type: "Checking", bank: "  " });
    expect(await list()).toHaveLength(1);
  });
});

interface Totals {
  count: number;
  sum: number;
}

function transactionTotals(current: TestEnv): Totals {
  return current.handle.sqlite
    .query<Totals, []>(
      "SELECT count(*) AS count, coalesce(sum(amount_cents), 0) AS sum FROM transactions",
    )
    .get() as Totals;
}

function bankColumns(current: TestEnv) {
  const accounts = current.handle.sqlite
    .query<{ id: string; name: string; bank: string | null }, []>(
      "SELECT id, name, bank FROM accounts ORDER BY id",
    )
    .all();
  const cards = current.handle.sqlite
    .query<{ id: string; bank: string | null }, []>("SELECT id, bank FROM cards ORDER BY id")
    .all();
  return { accounts, cards };
}

describe("deleting a bank", () => {
  test("migrating moves accounts, cards and derived credit card names to the target", async () => {
    const { env: current, send, list, creditCard } = setup();
    await creditCard("Panama Bank", "1234");
    await send("POST", "/api/banks", { name: "Banco General" });
    await send("POST", "/api/transactions", {
      accountId: "acc-checking",
      type: "RealExpense",
      amountCents: 500,
      category: "Food",
      description: "Lunch",
      occurredOn: "2026-12-16",
    });
    const banks = await list();
    const source = banks.find((bank) => bank.name === "Panama Bank");
    const target = banks.find((bank) => bank.name === "Banco General");
    const totalsBefore = transactionTotals(current);
    const before = bankColumns(current);

    const res = await send("DELETE", `/api/banks/${source?.id}`, { migrateToBankId: target?.id });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      name: "Panama Bank",
      migratedTo: "Banco General",
      accounts: 3,
      cards: 2,
    });

    const after = bankColumns(current);
    expect(after.accounts).toHaveLength(before.accounts.length);
    expect(after.cards).toHaveLength(before.cards.length);
    expect(after.accounts.filter((row) => row.bank === "Banco General")).toHaveLength(3);
    expect(
      after.accounts.find((row) => row.id !== "acc-credit" && row.name.includes("1234")),
    ).toMatchObject({
      name: "Banco General •••• 1234",
    });
    expect(after.accounts.find((row) => row.id === "acc-credit")?.name).toBe("Credit Card");
    expect(after.cards.every((row) => row.bank === "Banco General")).toBe(true);
    expect((await list()).map((bank) => bank.name)).toEqual(["Banco General"]);
    expect(transactionTotals(current)).toEqual(totalsBefore);

    const audit = new AuditService(current.handle, current.ledgerService).query({
      actionPrefix: "bank:delete",
    });
    expect(audit.items[0]).toMatchObject({ outcome: "ok", entityId: source?.id });
    expect(JSON.stringify(audit.items[0])).toContain("Banco General");
  });

  test("without a target the bank is cleared from accounts and cards and nothing else is deleted", async () => {
    const { env: current, send, list, creditCard } = setup();
    await creditCard("Panama Bank", "1234");
    const source = (await list())[0];
    const totalsBefore = transactionTotals(current);
    const before = bankColumns(current);

    const res = await send("DELETE", `/api/banks/${source?.id}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      name: "Panama Bank",
      migratedTo: null,
      accounts: 3,
      cards: 2,
    });

    const after = bankColumns(current);
    expect(after.accounts).toHaveLength(before.accounts.length);
    expect(after.cards).toHaveLength(before.cards.length);
    expect(after.accounts.every((row) => row.bank === null)).toBe(true);
    expect(after.cards.every((row) => row.bank === null)).toBe(true);
    expect(after.accounts.find((row) => row.name.includes("1234"))?.name).toBe("•••• 1234");
    expect(await list()).toEqual([]);
    expect(transactionTotals(current)).toEqual(totalsBefore);

    const cardsRes = await send("GET", "/api/cards");
    expect(cardsRes.status).toBe(200);
    const items = (
      (await cardsRes.json()) as {
        items: Array<{ bank: string | null; label: string }>;
      }
    ).items;
    expect(items).toHaveLength(before.cards.length);
    expect(items.every((card) => card.bank === null)).toBe(true);
  });

  test("a bank without usage is deleted even with no body", async () => {
    const { send, list } = setup();
    const created = (await (await send("POST", "/api/banks", { name: "Banistmo" })).json()) as {
      id: string;
    };
    expect((await send("DELETE", `/api/banks/${created.id}`)).status).toBe(200);
    expect((await list()).map((bank) => bank.name)).toEqual(["Panama Bank"]);
  });

  test("migrating to itself or to an unknown bank is rejected and changes nothing", async () => {
    const { env: current, send, list } = setup();
    const source = (await list())[0];
    const before = bankColumns(current);
    for (const target of [source?.id, "bank-missing"]) {
      const res = await send("DELETE", `/api/banks/${source?.id}`, { migrateToBankId: target });
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: "BANK_MIGRATE_TARGET_INVALID" });
    }
    expect(await list()).toHaveLength(1);
    expect(bankColumns(current)).toEqual(before);
  });

  test("deleting an unknown bank is a 404", async () => {
    const { send } = setup();
    expect((await send("DELETE", "/api/banks/bank-missing")).status).toBe(404);
  });
});

describe("bank filter on transactions", () => {
  async function seedMovements() {
    const context = setup();
    const { send } = context;
    await send("POST", "/api/accounts", { name: "Cash", type: "Checking" });
    await send("POST", "/api/accounts", {
      name: "Payroll",
      type: "Checking",
      bank: "Banco General",
    });
    const accountIds = context.env.handle.sqlite
      .query<{ id: string; name: string }, []>("SELECT id, name FROM accounts")
      .all();
    const idOf = (name: string) => accountIds.find((row) => row.name === name)?.id;
    for (const [name, description] of [
      ["Cash", "Cash lunch"],
      ["Payroll", "Payroll lunch"],
      ["Checking / Visa Debit", "Debit lunch"],
    ] as const) {
      await send("POST", "/api/transactions", {
        accountId: idOf(name),
        type: "RealExpense",
        amountCents: 500,
        category: "Food",
        description,
        occurredOn: "2026-12-16",
      });
    }
    const descriptions = async (query: string) =>
      (
        (await (await send("GET", `/api/transactions?${query}`)).json()) as {
          items: Array<{ description: string }>;
        }
      ).items
        .map((item) => item.description)
        .sort();
    return { descriptions };
  }

  test("filters by the bank of the movement's account, ignoring case", async () => {
    const { descriptions } = await seedMovements();
    expect(await descriptions("bank=banco%20general")).toEqual(["Payroll lunch"]);
    expect(await descriptions("bank=Panama%20Bank")).toEqual(["Debit lunch"]);
  });

  test("the none sentinel returns movements whose account has no bank", async () => {
    const { descriptions } = await seedMovements();
    expect(await descriptions(`bank=${NO_BANK_FILTER}`)).toEqual(["Cash lunch"]);
  });
});
