import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { mutationProposals } from "../../src/db/schema";
import { type TestEnv, createTestApp, createTestEnv } from "../helpers/test-env";

const TODAY = "2026-12-16";

describe("proposals staged against a state that has since changed", () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  afterEach(() => {
    env.cleanup();
  });

  function householdId() {
    const household = env.categoryService.list().find((category) => category.name === "Household");
    if (!household) throw new Error("seed has no Household category");
    return household.id;
  }

  function stageRename(key: string, name: string) {
    return env.proposalService.createProposal({
      idempotencyKey: key,
      source: "ai",
      summary: `Rename to ${name}`,
      payload: {
        action: "update_categories",
        data: { renames: [{ categoryId: householdId(), name }], assignments: [] },
      },
    }).proposal;
  }

  async function notificationProposalIds() {
    const res = await createTestApp(env).request("/api/notifications");
    const body = (await res.json()) as {
      items: Array<{ kind: string; entityId: string; resolvedAt: string | null }>;
    };
    return body.items
      .filter((item) => item.kind === "proposal.pending" && item.resolvedAt === null)
      .map((item) => item.entityId);
  }

  test("approving one category change supersedes the others staged against the same categories", async () => {
    const first = stageRename("rename-a", "Hogar");
    const second = stageRename("rename-b", "Casa");
    expect(await notificationProposalIds()).toEqual(expect.arrayContaining([first.id, second.id]));

    env.proposalService.approveProposal(first.id);

    expect(await notificationProposalIds()).not.toContain(second.id);
    expect(env.proposalService.listProposals("pending").map((p) => p.id)).not.toContain(second.id);
    const stored = env.handle.db
      .select()
      .from(mutationProposals)
      .where(eq(mutationProposals.id, second.id))
      .get();
    expect(stored?.status).toBe("superseded");
    expect(() => env.proposalService.approveProposal(second.id)).toThrow(/already superseded/);
    expect(env.categoryService.list().map((category) => category.name)).toContain("Hogar");
    expect(env.categoryService.list().map((category) => category.name)).not.toContain("Casa");
  });

  test("a change made outside proposals makes a staged one stale: hidden and refused", async () => {
    const staged = stageRename("rename-c", "Hogar");
    env.categoryService.update(householdId(), { name: "Casa" }, "user:ui");

    expect(await notificationProposalIds()).not.toContain(staged.id);
    expect(() => env.proposalService.approveProposal(staged.id)).toThrow(
      expect.objectContaining({ code: "SUPERSEDED" }),
    );
    expect(env.categoryService.list().map((category) => category.name)).toContain("Casa");
  });

  test("changes to unrelated data keep a staged category change valid", async () => {
    const staged = stageRename("rename-d", "Hogar");
    env.ledgerService.commitTransaction(
      {
        accountId: "acc-checking",
        type: "RealExpense",
        amountCents: 500,
        category: "Household",
        description: "Café",
        occurredOn: TODAY,
      },
      "test",
    );
    env.bankService.create("Banco Nuevo", "test");

    expect(await notificationProposalIds()).toContain(staged.id);
    env.proposalService.approveProposal(staged.id);
    expect(env.categoryService.list().map((category) => category.name)).toContain("Hogar");
  });

  test("account changes are hashed too: approving one supersedes its sibling", () => {
    const stage = (key: string, name: string) =>
      env.proposalService.createProposal({
        idempotencyKey: key,
        source: "ai",
        summary: `Rename checking to ${name}`,
        payload: {
          action: "update_accounts",
          data: {
            createBanks: [],
            bankRenames: [],
            createAccounts: [],
            accountUpdates: [{ accountId: "acc-checking", name }],
          },
        },
      }).proposal;
    const first = stage("acc-a", "Corriente");
    const second = stage("acc-b", "Principal");

    env.proposalService.approveProposal(first.id);

    expect(env.proposalService.listProposals("pending").map((p) => p.id)).not.toContain(second.id);
    expect(() => env.proposalService.approveProposal(second.id)).toThrow(/already superseded/);
  });

  test("only the entities a proposal touches are hashed: unrelated approvals and creations keep it valid", () => {
    const renameAccount = (key: string, accountId: string, name: string) =>
      env.proposalService.createProposal({
        idempotencyKey: key,
        source: "ai",
        summary: `Rename ${accountId}`,
        payload: {
          action: "update_accounts",
          data: {
            createBanks: [],
            bankRenames: [],
            createAccounts: [],
            accountUpdates: [{ accountId, name }],
          },
        },
      }).proposal;
    const checking = renameAccount("acc-c", "acc-checking", "Corriente");
    const savings = renameAccount("acc-s", "acc-savings", "Mi ahorro");
    const otherCategory = env.categoryService.create("Mascotas", "test");
    const pets = env.proposalService.createProposal({
      idempotencyKey: "cat-pets",
      source: "ai",
      summary: "Rename pets",
      payload: {
        action: "update_categories",
        data: { renames: [{ categoryId: otherCategory.id, name: "Perros" }], assignments: [] },
      },
    }).proposal;
    const household = stageRename("rename-e", "Hogar");

    env.proposalService.approveProposal(checking.id);
    env.proposalService.approveProposal(household.id);
    env.bankService.create("Banco Nuevo", "test");
    env.categoryService.create("Viajes", "test");

    const pendingIds = env.proposalService.listProposals("pending").map((p) => p.id);
    expect(pendingIds).toEqual(expect.arrayContaining([savings.id, pets.id]));
    env.proposalService.approveProposal(savings.id);
    env.proposalService.approveProposal(pets.id);
  });

  test("approving a superseded proposal over HTTP is refused with SUPERSEDED and applies nothing", async () => {
    const staged = stageRename("rename-http", "Hogar");
    const app = createTestApp(env);
    const patch = await app.request(`/api/categories/${householdId()}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Casa" }),
    });
    expect(patch.status).toBe(200);

    const approve = await app.request(`/api/proposals/${staged.id}/approve`, { method: "POST" });

    expect(approve.status).toBe(409);
    expect(((await approve.json()) as { error: string }).error).toBe("SUPERSEDED");
    expect(env.categoryService.list().map((category) => category.name)).toContain("Casa");
    expect(env.categoryService.list().map((category) => category.name)).not.toContain("Hogar");
  });

  test("proposals staged before hashing existed keep working as before", () => {
    const legacy = stageRename("rename-legacy", "Hogar");
    env.handle.db
      .update(mutationProposals)
      .set({ baseStateHash: null })
      .where(eq(mutationProposals.id, legacy.id))
      .run();

    expect(env.proposalService.listProposals("pending").map((p) => p.id)).toContain(legacy.id);
    env.proposalService.approveProposal(legacy.id);
    expect(env.categoryService.list().map((category) => category.name)).toContain("Hogar");
  });

  test("ledger proposals keep the revision flow: a stale one stays listed for reconfirmation", () => {
    const stage = (key: string) =>
      env.proposalService.createProposal({
        idempotencyKey: key,
        source: "ai",
        summary: "Coffee",
        payload: {
          action: "create_transaction",
          data: {
            accountId: "acc-checking",
            type: "RealExpense",
            amountCents: 300,
            category: "Household",
            description: "Café",
            occurredOn: TODAY,
          },
        },
      }).proposal;
    const first = stage("coffee-a");
    const second = stage("coffee-b");

    env.proposalService.approveProposal(first.id);

    const pending = env.proposalService.listProposals("pending").find((p) => p.id === second.id);
    expect(pending?.preview?.isStale).toBe(true);
  });
});
