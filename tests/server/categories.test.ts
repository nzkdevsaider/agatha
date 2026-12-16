import { afterEach, describe, expect, test } from "bun:test";
import { AuditService } from "../../src/services/audit-service";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

let env: TestEnv | undefined;

afterEach(() => {
  env?.cleanup();
  env = undefined;
});

interface CategoryView {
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
    ((await (await send("GET", "/api/categories")).json()) as { items: CategoryView[] }).items;
  const expense = (category: string, description = "Coffee") =>
    send("POST", "/api/transactions", {
      accountId: "acc-checking",
      type: "RealExpense",
      amountCents: 500,
      category,
      description,
      occurredOn: "2026-12-16",
    });
  return { env, send, list, expense };
}

describe("categories catalog", () => {
  test("lists the seeded categories with their usage count", async () => {
    const { list } = setup();
    const categories = await list();
    const names = categories.map((category) => category.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(names).toEqual(expect.arrayContaining(["Household", "Savings", "Utilities"]));
    expect(categories.every((category) => category.isActive)).toBe(true);
  });

  test("creating an existing name ignoring case returns the existing category", async () => {
    const { send, list } = setup();
    const before = await list();
    const household = before.find((category) => category.name === "Household");
    const res = await send("POST", "/api/categories", { name: "  household " });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: household?.id, name: "Household" });
    expect((await list()).length).toBe(before.length);
  });

  test("creating a new name returns 201 and lists it", async () => {
    const { send, list } = setup();
    const res = await send("POST", "/api/categories", { name: "Pets" });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ name: "Pets", isActive: true, usageCount: 0 });
    expect((await list()).map((category) => category.name)).toContain("Pets");
  });

  test("renaming cascades to transactions and templates and is audited", async () => {
    const { env: current, send, list, expense } = setup();
    await expense("Utilities", "Water bill");
    const utilities = (await list()).find((category) => category.name === "Utilities");
    expect(utilities?.usageCount).toBeGreaterThan(0);

    const res = await send("PATCH", `/api/categories/${utilities?.id}`, { name: "Services" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: utilities?.id, name: "Services" });

    const txCategories = current.handle.sqlite
      .query<{ category: string }, []>("SELECT DISTINCT category FROM transactions")
      .all()
      .map((row) => row.category);
    expect(txCategories).toContain("Services");
    expect(txCategories).not.toContain("Utilities");
    const tplCategories = current.handle.sqlite
      .query<{ category: string }, []>("SELECT DISTINCT category FROM recurring_templates")
      .all()
      .map((row) => row.category);
    expect(tplCategories).not.toContain("Utilities");
    expect(tplCategories).toContain("Services");

    const audit = new AuditService(current.handle, current.ledgerService).query({
      actionPrefix: "category:rename",
    });
    expect(audit.items[0]).toMatchObject({ outcome: "ok", entityId: utilities?.id });
  });

  test("renaming onto another existing name is a conflict", async () => {
    const { send, list } = setup();
    const categories = await list();
    const household = categories.find((category) => category.name === "Household");
    const res = await send("PATCH", `/api/categories/${household?.id}`, { name: "savings" });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "CATEGORY_NAME_TAKEN" });
  });

  test("a category can be deactivated and activated again", async () => {
    const { send, list } = setup();
    const savings = (await list()).find((category) => category.name === "Savings");
    await send("PATCH", `/api/categories/${savings?.id}`, { isActive: false });
    expect((await list()).find((category) => category.id === savings?.id)?.isActive).toBe(false);
    await send("PATCH", `/api/categories/${savings?.id}`, { isActive: true });
    expect((await list()).find((category) => category.id === savings?.id)?.isActive).toBe(true);
  });

  test("patching an unknown category is a 404", async () => {
    const { send } = setup();
    const res = await send("PATCH", "/api/categories/cat-missing", { isActive: false });
    expect(res.status).toBe(404);
  });
});

describe("categories on ledger writes", () => {
  test("a blank category is rejected and creates nothing", async () => {
    const { expense, list } = setup();
    const before = (await list()).length;
    expect((await expense("   ")).status).toBe(400);
    expect((await list()).length).toBe(before);
  });

  test("posting a transaction with an unknown category creates it", async () => {
    const { expense, list } = setup();
    expect((await list()).map((category) => category.name)).not.toContain("Pets");
    const res = await expense("Pets", "Dog food");
    expect(res.status).toBe(201);
    const pets = (await list()).find((category) => category.name === "Pets");
    expect(pets).toMatchObject({ isActive: true, usageCount: 1 });
  });

  test("a known category written with other casing is stored with the catalog name", async () => {
    const { env: current, expense, list } = setup();
    await expense("household", "Detergent");
    const stored = current.handle.sqlite
      .query<{ category: string }, []>(
        "SELECT category FROM transactions WHERE description = 'Detergent'",
      )
      .get();
    expect(stored?.category).toBe("Household");
    expect((await list()).filter((c) => c.name.toLowerCase() === "household").length).toBe(1);
  });

  test("creating a template with an unknown category creates it", async () => {
    const { send, list } = setup();
    const res = await send("POST", "/api/templates", {
      name: "Vet",
      type: "RealExpense",
      category: "PetCare",
      expectedCents: 2000,
      assignedCycle: "Q15",
      dueDay: 20,
    });
    expect(res.status).toBe(201);
    expect((await list()).map((category) => category.name)).toContain("PetCare");
  });

  test("an approved proposal with an unknown category creates it", async () => {
    const { env: current, send, list } = setup();
    const created = current.proposalService.createProposal({
      idempotencyKey: "cat-proposal",
      source: "ai",
      summary: "Gift",
      payload: {
        action: "create_transaction",
        data: {
          accountId: "acc-checking",
          type: "RealExpense",
          amountCents: 1000,
          category: "Gifts",
          description: "Birthday gift",
          occurredOn: "2026-12-16",
        },
      },
    });
    const res = await send("POST", `/api/proposals/${created.proposal.id}/approve`, {});
    expect(res.status).toBe(200);
    expect((await list()).map((category) => category.name)).toContain("Gifts");
  });
});

describe("transaction category", () => {
  test("setting the category of a transfer updates both legs and nothing else", async () => {
    const { env: current, send, list } = setup();
    const created = await send("POST", "/api/transactions", {
      accountId: "acc-checking",
      counterpartyAccountId: "acc-savings",
      type: "Transfer",
      amountCents: 2500,
      category: "Savings",
      description: "Move to savings",
      occurredOn: "2026-12-16",
    });
    const { transactionId } = (await created.json()) as { transactionId: string };
    const before = current.handle.sqlite
      .query<Record<string, unknown>, [string]>(
        "SELECT id, account_id, type, amount_cents, occurred_on, posted_on, pay_cycle_id, description, transfer_group_id FROM transactions WHERE transfer_group_id = (SELECT transfer_group_id FROM transactions WHERE id = ?) ORDER BY id",
      )
      .all(transactionId);
    const revisionBefore = current.ledgerService.getLedgerRevision();

    const res = await send("PATCH", `/api/transactions/${transactionId}/category`, {
      category: "Rainy day",
    });
    expect(res.status).toBe(200);

    const legs = current.handle.sqlite
      .query<{ category: string }, [string]>(
        "SELECT category FROM transactions WHERE transfer_group_id = (SELECT transfer_group_id FROM transactions WHERE id = ?)",
      )
      .all(transactionId);
    expect(legs.map((leg) => leg.category)).toEqual(["Rainy day", "Rainy day"]);
    const after = current.handle.sqlite
      .query<Record<string, unknown>, [string]>(
        "SELECT id, account_id, type, amount_cents, occurred_on, posted_on, pay_cycle_id, description, transfer_group_id FROM transactions WHERE transfer_group_id = (SELECT transfer_group_id FROM transactions WHERE id = ?) ORDER BY id",
      )
      .all(transactionId);
    expect(after).toEqual(before);
    expect(current.ledgerService.getLedgerRevision()).toBe(revisionBefore);
    expect((await list()).map((category) => category.name)).toContain("Rainy day");

    const audit = new AuditService(current.handle, current.ledgerService).query({
      actionPrefix: "transaction:set_category",
    });
    expect(audit.items[0]).toMatchObject({
      outcome: "ok",
      actor: "user:ui",
      entityType: "transaction",
      entityId: transactionId,
    });
  });

  test("setting the category of an unknown transaction is a 404", async () => {
    const { send } = setup();
    const res = await send("PATCH", "/api/transactions/tx-missing/category", { category: "Food" });
    expect(res.status).toBe(404);
  });

  test("an empty category is rejected", async () => {
    const { send, expense } = setup();
    const created = (await (await expense("Food")).json()) as { transactionId: string };
    const res = await send("PATCH", `/api/transactions/${created.transactionId}/category`, {
      category: "  ",
    });
    expect(res.status).toBe(400);
  });

  test("the transactions list filters by category ignoring case and combines with other filters", async () => {
    const { send, expense } = setup();
    await expense("Pets", "Dog food");
    await expense("Pets", "Leash");
    await expense("Food", "Lunch");
    const body = async (query: string) =>
      (await (await send("GET", `/api/transactions${query}`)).json()) as {
        total: number;
        items: Array<{ description: string; category: string }>;
      };
    const pets = await body("?category=pets");
    expect(pets.total).toBe(2);
    expect(pets.items.map((item) => item.description).sort()).toEqual(["Dog food", "Leash"]);
    expect((await body("?category=Pets&q=leash")).items.map((item) => item.description)).toEqual([
      "Leash",
    ]);
  });
});
