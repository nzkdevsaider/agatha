import { describe, expect, test } from "bun:test";
import { createAgathaApp } from "../../src/server/routes";
import { createTestEnv } from "../helpers/test-env";

describe("v1.2: extensible obligations, grace windows, virtual tentative movements, & dedicated rules", () => {
  test("virtual tentative movements stay read-only on GET, survive template edits after dismiss, and prevent double payment", async () => {
    const env = createTestEnv();
    try {
      const app = createAgathaApp({
        handle: env.handle,
        ledgerService: env.ledgerService,
        queryService: env.queryService,
        proposalService: env.proposalService,
        receiptStore: env.receiptStore,
        dataDir: env.dataDir,
        backupDir: env.backupDir,
        captureToken: "v12-secret-token",
      });

      // Load dashboard on Dec 20 (materializes Q15 obligations, Smart Fit due Dec 20)
      const dash1 = await app.request("/api/dashboard?today=2026-12-20&payCycleId=2026-12-Q15");
      expect(dash1.status).toBe(200);
      const d1 = (await dash1.json()) as {
        obligations: Array<{ id: string; templateId: string; status: string }>;
        pendingTentativeCount: number;
      };
      const smartFit = d1.obligations.find((o) => o.templateId === "tpl-smartfit");
      expect(smartFit).toBeDefined();
      expect(smartFit?.status).toBe("Due");
      expect(d1.pendingTentativeCount).toBeGreaterThan(0);

      // GET /api/tentative-movements projects Smart Fit without writing to mutation_proposals
      const tmRes = await app.request("/api/tentative-movements?today=2026-12-20");
      expect(tmRes.status).toBe(200);
      const tmBody = (await tmRes.json()) as {
        virtualObligations: Array<{ obligationId: string; source: string }>;
        proposals: unknown[];
      };
      expect(tmBody.proposals.length).toBe(0);
      expect(tmBody.virtualObligations.some((v) => v.obligationId === smartFit?.id)).toBe(true);

      // Dismiss (Reject) Smart Fit tentative movement
      const dismissRes = await app.request(`/api/obligations/${smartFit?.id}/dismiss-tentative`, {
        method: "POST",
      });
      expect(dismissRes.status).toBe(200);

      // Edit Smart Fit expectedCents & maxGraceDays — reloading dashboard must NOT throw 409 and must NOT regenerate notification
      const patchRes = await app.request("/api/templates/tpl-smartfit", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedCents: 2999, maxGraceDays: 3 }),
      });
      expect(patchRes.status).toBe(200);

      const tmAfterDismiss = await app.request("/api/tentative-movements?today=2026-12-22");
      expect(tmAfterDismiss.status).toBe(200);
      const tmAfterBody = (await tmAfterDismiss.json()) as {
        virtualObligations: Array<{ obligationId: string }>;
      };
      expect(tmAfterBody.virtualObligations.some((v) => v.obligationId === smartFit?.id)).toBe(
        false,
      );

      // On Dec 22, Smart Fit (due Dec 20, maxGraceDays 3) is GracePeriod with 1 day left
      const dashGrace = await app.request("/api/dashboard?today=2026-12-22&payCycleId=2026-12-Q15");
      const dGrace = (await dashGrace.json()) as {
        obligations: Array<{
          id: string;
          templateId: string;
          status: string;
          graceDaysRemaining: number | null;
        }>;
      };
      const sfGrace = dGrace.obligations.find((o) => o.templateId === "tpl-smartfit");
      expect(sfGrace?.status).toBe("GracePeriod");
      expect(sfGrace?.graceDaysRemaining).toBe(1);

      // On Dec 31 (Q30), unpaid Q15 obligations surface in pendingPreviousObligations
      const dashQ30 = await app.request("/api/dashboard?today=2026-12-31&payCycleId=2026-12-Q30");
      const dQ30 = (await dashQ30.json()) as {
        pendingPreviousObligations: Array<{ id: string; templateId: string; status: string }>;
        priorCycleUnpaidCount: number;
      };
      expect(dQ30.priorCycleUnpaidCount).toBeGreaterThan(0);
      const sfPrior = dQ30.pendingPreviousObligations.find((o) => o.templateId === "tpl-smartfit");
      expect(sfPrior).toBeDefined();
      expect(sfPrior?.status).toBe("Overdue");

      // Paying an obligation twice returns 409 OBLIGATION_ALREADY_PAID
      const pay1 = await app.request(`/api/obligations/${smartFit?.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actualCents: 2888,
          paidOn: "2026-12-22",
          accountId: "acc-checking",
        }),
      });
      expect(pay1.status).toBe(200);

      const pay2 = await app.request(`/api/obligations/${smartFit?.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actualCents: 2888,
          paidOn: "2026-12-22",
          accountId: "acc-checking",
        }),
      });
      expect(pay2.status).toBe(409);
    } finally {
      env.cleanup();
    }
  });

  test("custom obligation types, Cards account provisioning/linking, and dedicated Rules CRUD with AuthGuard", async () => {
    const env = createTestEnv();
    try {
      const app = createAgathaApp({
        handle: env.handle,
        ledgerService: env.ledgerService,
        queryService: env.queryService,
        proposalService: env.proposalService,
        receiptStore: env.receiptStore,
        dataDir: env.dataDir,
        backupDir: env.backupDir,
        captureToken: "v12-secret-token",
      });

      const typesRes = await app.request("/api/obligation-types");
      expect(typesRes.status).toBe(200);
      const typesBody = (await typesRes.json()) as {
        items: Array<{ id: string; slug: string; handlerKind: string }>;
      };
      expect(typesBody.items.some((t) => t.id === "type-cards" && t.handlerKind === "card")).toBe(
        true,
      );

      const deleteType = await app.request("/api/obligation-types/type-cards", {
        method: "DELETE",
      });
      expect(deleteType.status).toBe(404);

      const createType = await app.request("/api/obligation-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Educación" }),
      });
      expect(createType.status).toBe(404);
      const typesAfter = (await (await app.request("/api/obligation-types")).json()) as {
        items: Array<{ id: string }>;
      };
      expect(typesAfter.items.map((type) => type.id).sort()).toEqual([
        "type-accounts",
        "type-cards",
        "type-services",
        "type-subscriptions",
      ]);

      // Creating a Cards obligation with new cardAccount auto-provisions a physical CreditCard account
      const createCardOb = await app.request("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "BAC Mastercard Payment",
          type: "Transfer",
          category: "Debt",
          expectedCents: 5000,
          assignedCycle: "Q15",
          dueDay: 15,
          maxGraceDays: 2,
          obligationTypeId: "type-cards",
          cardAccount: {
            name: "BAC Mastercard",
            type: "CreditCard",
            openingBalanceCents: -25000,
            bank: "BAC Credomatic",
            provider: "MASTERCARD",
            last4: "4321",
            dueDay: 15,
            closingDay: 17,
            monthlyInterestBps: 200,
          },
        }),
      });
      expect(createCardOb.status).toBe(201);
      const cardTpl = (await createCardOb.json()) as {
        id: string;
        counterpartyAccountId: string;
        linkedAccount: { id: string; type: string };
      };
      expect(cardTpl.linkedAccount.type).toBe("CreditCard");
      expect(cardTpl.counterpartyAccountId).toBe(cardTpl.linkedAccount.id);

      // Linking a second obligation to the SAME CreditCard account does NOT duplicate accounts
      const accountsBefore = (
        (await (await app.request("/api/accounts")).json()) as { items: unknown[] }
      ).items.length;

      const secondCardOb = await app.request("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "BAC Annual Membership",
          type: "Transfer",
          category: "Debt",
          expectedCents: 4500,
          assignedCycle: "Q30",
          dueDay: 30,
          cadence: "annual",
          dueMonth: 11,
          obligationTypeId: "type-cards",
          linkedAccountId: cardTpl.linkedAccount.id,
        }),
      });
      expect(secondCardOb.status).toBe(201);

      const accountsAfter = (
        (await (await app.request("/api/accounts")).json()) as { items: unknown[] }
      ).items.length;
      expect(accountsAfter).toBe(accountsBefore);

      // Dedicated Rules CRUD + AuthGuard protection on proxied requests
      const blockedRule = await app.request("/api/rules/carryover", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "CF-Connecting-IP": "1.2.3.4",
        },
        body: JSON.stringify({
          name: "Unauthorized Rule",
          targetMonth: 6,
          targetHalf: "Q15",
          expectedCurrentCycleNetCents: 53400,
          expectedNextCycleReserveCents: 53400,
          releaseDay: 30,
        }),
      });
      expect(blockedRule.status).toBe(403);

      const createRule = await app.request("/api/rules/carryover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Mid-Year Reserve",
          targetMonth: 6,
          targetHalf: "Q15",
          expectedCurrentCycleNetCents: 53400,
          expectedNextCycleReserveCents: 20000,
          releaseDay: 30,
        }),
      });
      expect(createRule.status).toBe(201);
      const createdRule = (await createRule.json()) as { item: { id: string; isActive: boolean } };

      const patchRule = await app.request(`/api/rules/carryover/${createdRule.item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: false }),
      });
      expect(patchRule.status).toBe(200);
      expect(((await patchRule.json()) as { item: { isActive: boolean } }).item.isActive).toBe(
        false,
      );

      const renameRule = await app.request(`/api/rules/carryover/${createdRule.item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Renamed Reserve" }),
      });
      expect(renameRule.status).toBe(200);
      expect(
        ((await renameRule.json()) as { item: { name: string; isActive: boolean } }).item,
      ).toMatchObject({ name: "Renamed Reserve", isActive: false });

      const delRule = await app.request(`/api/rules/carryover/${createdRule.item.id}`, {
        method: "DELETE",
      });
      expect(delRule.status).toBe(200);
    } finally {
      env.cleanup();
    }
  });
});
