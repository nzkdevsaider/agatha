import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { auditEvents, transactions } from "../../src/db/schema";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

let env: TestEnv;

afterEach(() => env?.cleanup());

interface ObligationView {
  id: string;
  templateId: string;
  payCycleId: string;
  dueDate: string;
  status: string;
  actualCents: number | null;
  paidOn: string | null;
  receiptId: string | null;
  transactionId: string | null;
  hasReceipt: boolean;
}

const TODAY = "2026-12-21";

function setup() {
  env = createTestEnv();
  return createTestApp(env);
}

type App = ReturnType<typeof setup>;

async function send(app: App, method: string, url: string, body?: unknown) {
  const res = await app.request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function cycleObligations(app: App, payCycleId: string): Promise<ObligationView[]> {
  const res = await app.request(`/api/dashboard?today=${TODAY}&payCycleId=${payCycleId}`);
  return ((await res.json()) as { obligations: ObligationView[] }).obligations;
}

async function findObligation(app: App, templateId: string, payCycleId = "2026-12-Q15") {
  const found = (await cycleObligations(app, payCycleId)).find((o) => o.templateId === templateId);
  if (!found) throw new Error(`Missing obligation ${templateId}`);
  return found;
}

const payBody = (overrides: Record<string, unknown> = {}) => ({
  actualCents: 2888,
  paidOn: TODAY,
  accountId: "acc-checking",
  ...overrides,
});

async function storeReceipt(): Promise<string> {
  const stored = await env.receiptStore.saveReceipt({
    buffer: new TextEncoder().encode("%PDF-1.4 receipt"),
    originalName: "comprobante.pdf",
  });
  return stored.id;
}

describe("undo payment", () => {
  test("restores balances, keeps the ledger append-only and reopens the tentative movement", async () => {
    const app = setup();
    const smartFit = await findObligation(app, "tpl-smartfit");
    const balancesBefore = env.ledgerService.getAccountBalances();
    const rowsBefore = env.handle.db.select().from(transactions).all();

    expect((await send(app, "POST", `/api/obligations/${smartFit.id}/pay`, payBody())).status).toBe(
      200,
    );
    const paid = await findObligation(app, "tpl-smartfit");
    expect(paid.status).toBe("PaidUnverified");

    const undone = await send(app, "POST", `/api/obligations/${smartFit.id}/unpay`);
    expect(undone.status).toBe(200);

    expect(env.ledgerService.getAccountBalances()).toEqual(balancesBefore);

    const rowsAfter = env.handle.db.select().from(transactions).all();
    expect(rowsAfter.length).toBe(rowsBefore.length + 2);
    const original = rowsAfter.find((row) => row.id === paid.transactionId);
    expect(original?.amountCents).toBe(-2888);
    const reversal = rowsAfter.find(
      (row) => !rowsBefore.some((before) => before.id === row.id) && row.id !== paid.transactionId,
    );
    expect(reversal?.amountCents).toBe(2888);
    expect(reversal?.type).toBe("ReconciliationAdjustment");
    expect(reversal?.category).toBe(original?.category);
    expect(reversal?.payCycleId).toBe(original?.payCycleId);

    const reopened = await findObligation(app, "tpl-smartfit");
    expect(reopened.status).toBe("Overdue");
    expect(reopened.transactionId).toBeNull();
    expect(reopened.actualCents).toBeNull();
    expect(reopened.paidOn).toBeNull();
    expect(reopened.receiptId).toBeNull();

    const tentative = env.queryService.getPendingTentativeMovements(TODAY as never, 50);
    expect(tentative.some((movement) => movement.obligationId === smartFit.id)).toBe(true);
  });

  test("reverses every leg of a transfer", async () => {
    const app = setup();
    const savings = await findObligation(app, "tpl-savings-q15");
    const balancesBefore = env.ledgerService.getAccountBalances();

    await send(
      app,
      "POST",
      `/api/obligations/${savings.id}/pay`,
      payBody({ actualCents: 4000, counterpartyAccountId: "acc-savings" }),
    );
    expect(env.ledgerService.getAccountBalances()).not.toEqual(balancesBefore);

    expect((await send(app, "POST", `/api/obligations/${savings.id}/unpay`)).status).toBe(200);
    expect(env.ledgerService.getAccountBalances()).toEqual(balancesBefore);
  });

  test("detaches the receipt but keeps the file", async () => {
    const app = setup();
    const smartFit = await findObligation(app, "tpl-smartfit");
    const receiptId = await storeReceipt();
    await send(app, "POST", `/api/obligations/${smartFit.id}/pay`, payBody({ receiptId }));
    expect((await findObligation(app, "tpl-smartfit")).status).toBe("PaidWithProof");

    await send(app, "POST", `/api/obligations/${smartFit.id}/unpay`);

    const reopened = await findObligation(app, "tpl-smartfit");
    expect(reopened.receiptId).toBeNull();
    expect(reopened.hasReceipt).toBe(false);
    expect(env.receiptStore.getReceiptFile(receiptId)).not.toBeNull();
  });

  test("an unpaid obligation cannot be undone", async () => {
    const app = setup();
    const smartFit = await findObligation(app, "tpl-smartfit");
    const res = await send(app, "POST", `/api/obligations/${smartFit.id}/unpay`);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("OBLIGATION_NOT_PAID");
  });

  test("an unknown obligation returns 404", async () => {
    const app = setup();
    const res = await send(app, "POST", "/api/obligations/missing/unpay");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("OBLIGATION_NOT_FOUND");
  });

  test("the obligation can be paid again after undoing", async () => {
    const app = setup();
    const smartFit = await findObligation(app, "tpl-smartfit");
    await send(app, "POST", `/api/obligations/${smartFit.id}/pay`, payBody());
    await send(app, "POST", `/api/obligations/${smartFit.id}/unpay`);
    const again = await send(app, "POST", `/api/obligations/${smartFit.id}/pay`, payBody());
    expect(again.status).toBe(200);
    expect((await findObligation(app, "tpl-smartfit")).status).toBe("PaidUnverified");
  });
});

describe("attach receipt after paying", () => {
  test("moves the obligation to PaidWithProof and links the transaction", async () => {
    const app = setup();
    const smartFit = await findObligation(app, "tpl-smartfit");
    await send(app, "POST", `/api/obligations/${smartFit.id}/pay`, payBody());
    const paid = await findObligation(app, "tpl-smartfit");
    expect(paid.status).toBe("PaidUnverified");

    const receiptId = await storeReceipt();
    const res = await send(app, "POST", `/api/obligations/${smartFit.id}/receipt`, { receiptId });
    expect(res.status).toBe(200);

    const attached = await findObligation(app, "tpl-smartfit");
    expect(attached.status).toBe("PaidWithProof");
    expect(attached.receiptId).toBe(receiptId);
    expect(attached.hasReceipt).toBe(true);
    const row = env.handle.db
      .select()
      .from(transactions)
      .where(eq(transactions.id, paid.transactionId as string))
      .get();
    expect(row?.receiptId).toBe(receiptId);
  });

  test("an unpaid obligation cannot receive a receipt", async () => {
    const app = setup();
    const smartFit = await findObligation(app, "tpl-smartfit");
    const receiptId = await storeReceipt();
    const res = await send(app, "POST", `/api/obligations/${smartFit.id}/receipt`, { receiptId });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("OBLIGATION_NOT_PAID");
  });

  test("an unknown receipt returns 404", async () => {
    const app = setup();
    const smartFit = await findObligation(app, "tpl-smartfit");
    await send(app, "POST", `/api/obligations/${smartFit.id}/pay`, payBody());
    const res = await send(app, "POST", `/api/obligations/${smartFit.id}/receipt`, {
      receiptId: "rcpt-missing",
    });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("RECEIPT_NOT_FOUND");
  });
});

describe("obligation history", () => {
  test("lists obligations from previous cycles newest first with their status", async () => {
    const app = setup();
    await cycleObligations(app, "2026-11-Q15");
    await cycleObligations(app, "2026-12-Q15");
    const smartFit = await findObligation(app, "tpl-smartfit");
    await send(app, "POST", `/api/obligations/${smartFit.id}/pay`, payBody());

    const res = await send(app, "GET", `/api/obligations/history?today=${TODAY}`);
    expect(res.status).toBe(200);
    const items = res.body.items as ObligationView[];
    const november = items.find(
      (o) => o.templateId === "tpl-smartfit" && o.payCycleId === "2026-11-Q15",
    );
    expect(november?.status).toBe("Overdue");
    const december = items.find(
      (o) => o.templateId === "tpl-smartfit" && o.payCycleId === "2026-12-Q15",
    );
    expect(december?.status).toBe("PaidUnverified");
    const dueDates = items.map((o) => o.dueDate);
    expect(dueDates).toEqual([...dueDates].sort().reverse());
    expect(res.body.totalCount).toBe(items.length);
  });

  test("filters by cycle, status and date range and paginates", async () => {
    const app = setup();
    await cycleObligations(app, "2026-11-Q15");
    await cycleObligations(app, "2026-12-Q15");

    const byCycle = await send(
      app,
      "GET",
      `/api/obligations/history?today=${TODAY}&payCycleId=2026-11-Q15`,
    );
    const novemberItems = byCycle.body.items as ObligationView[];
    expect(novemberItems.length).toBeGreaterThan(0);
    expect(novemberItems.every((o) => o.payCycleId === "2026-11-Q15")).toBe(true);

    const byStatus = await send(
      app,
      "GET",
      `/api/obligations/history?today=${TODAY}&status=Overdue`,
    );
    expect((byStatus.body.items as ObligationView[]).every((o) => o.status === "Overdue")).toBe(
      true,
    );

    const byRange = await send(
      app,
      "GET",
      `/api/obligations/history?today=${TODAY}&from=2026-12-01&to=2026-12-31`,
    );
    expect(
      (byRange.body.items as ObligationView[]).every(
        (o) => o.dueDate >= "2026-12-01" && o.dueDate <= "2026-12-31",
      ),
    ).toBe(true);

    const page = await send(app, "GET", `/api/obligations/history?today=${TODAY}&limit=2&offset=1`);
    expect((page.body.items as ObligationView[]).length).toBe(2);
    expect(page.body.totalCount as number).toBeGreaterThan(2);
  });

  test("lists only cycles before a given cycle", async () => {
    const app = setup();
    await cycleObligations(app, "2026-11-Q15");
    await cycleObligations(app, "2026-12-Q15");

    const res = await send(
      app,
      "GET",
      `/api/obligations/history?today=${TODAY}&beforePayCycleId=2026-12-Q15`,
    );
    expect(res.status).toBe(200);
    const cycles = new Set((res.body.items as ObligationView[]).map((o) => o.payCycleId));
    expect(cycles.has("2026-11-Q15")).toBe(true);
    expect(cycles.has("2026-12-Q15")).toBe(false);
    expect(res.body.totalCount).toBe((res.body.items as ObligationView[]).length);
  });
});

describe("audit", () => {
  test("records undo and receipt attachment", async () => {
    const app = setup();
    const smartFit = await findObligation(app, "tpl-smartfit");
    await send(app, "POST", `/api/obligations/${smartFit.id}/pay`, payBody());
    await send(app, "POST", `/api/obligations/${smartFit.id}/receipt`, {
      receiptId: await storeReceipt(),
    });
    await send(app, "POST", `/api/obligations/${smartFit.id}/unpay`);

    const events = env.handle.db.select().from(auditEvents).all();
    const unpay = events.find((event) => event.action === "obligation:unpay");
    expect(unpay?.actor).toBe("user:ui");
    expect(unpay?.entityType).toBe("obligation");
    expect(unpay?.entityId).toBe(smartFit.id);
    const attach = events.find((event) => event.action === "obligation:attach_receipt");
    expect(attach?.actor).toBe("user:ui");
    expect(attach?.entityId).toBe(smartFit.id);
  });
});
