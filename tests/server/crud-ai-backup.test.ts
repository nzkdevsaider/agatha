import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createAgathaApp } from "../../src/server/routes";
import { AiChatService } from "../../src/services/ai-chat-service";
import { AuditService } from "../../src/services/audit-service";
import { AutoBackupScheduler } from "../../src/storage/backup";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

describe("CRUD APIs, smart 5-min auto-backup, and OpenAI-compatible AI chat", () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  afterEach(() => {
    env.cleanup();
  });

  test("creates and updates accounts/cards and recurring obligations", async () => {
    const app = createAgathaApp({
      handle: env.handle,
      ledgerService: env.ledgerService,
      queryService: env.queryService,
      proposalService: env.proposalService,
      receiptStore: env.receiptStore,
      dataDir: env.dataDir,
      backupDir: env.backupDir,
    });

    // Create a second credit card
    const accRes = await app.request("http://127.0.0.1:3001/api/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Backup Mastercard",
        type: "CreditCard",
        openingBalanceCents: 0,
        provider: "MASTERCARD",
        bank: "BAC Panama",
        accountNumber: "4821",
        dueDay: 15,
        closingDay: 17,
        monthlyInterestBps: 200,
      }),
    });
    expect(accRes.status).toBe(201);
    const createdAcc = (await accRes.json()) as { id: string; accountNumber: string };
    expect(createdAcc.accountNumber).toBe("4821");

    // Update account bank name
    const patchAcc = await app.request(`http://127.0.0.1:3001/api/accounts/${createdAcc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bank: "Banco General" }),
    });
    expect(patchAcc.status).toBe(200);

    // Create recurring obligation template
    const tplRes = await app.request("http://127.0.0.1:3001/api/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Mobile Plan",
        type: "RealExpense",
        category: "Utilities",
        expectedCents: 2500,
        assignedCycle: "Q30",
        dueDay: 30,
        cadence: "monthly",
        accountId: "acc-checking",
      }),
    });
    expect(tplRes.status).toBe(201);
    const createdTpl = (await tplRes.json()) as { id: string };

    // Soft-delete template
    const delRes = await app.request(`http://127.0.0.1:3001/api/templates/${createdTpl.id}`, {
      method: "DELETE",
    });
    expect(delRes.status).toBe(200);
    const delJson = (await delRes.json()) as { isActive: boolean };
    expect(delJson.isActive).toBe(false);
  });

  test("AutoBackupScheduler backs up only when revision or receipts change", () => {
    const scheduler = new AutoBackupScheduler({
      handle: env.handle,
      dataDir: env.dataDir,
      backupDir: env.backupDir,
      intervalMs: 300_000,
    });

    // First run is dirty -> creates snapshot
    const first = scheduler.runIfDirty();
    expect(first).not.toBeNull();
    expect(scheduler.isDirty()).toBe(false);

    // Second run with no changes -> skips snapshot
    const second = scheduler.runIfDirty();
    expect(second).toBeNull();

    // Commit a transaction -> marks dirty -> third run creates snapshot
    env.ledgerService.commitTransaction(
      {
        accountId: "acc-checking",
        type: "Income",
        amountCents: 53400,
        category: "Payroll",
        description: "Q15 Payday",
        occurredOn: "2026-12-15",
      },
      "user",
    );
    expect(scheduler.isDirty()).toBe(true);
    const third = scheduler.runIfDirty();
    expect(third).not.toBeNull();
  });

  test("AiChatService executes tool-calling loop and stages proposals safely", async () => {
    let callCount = 0;
    const mockFetch: typeof fetch = (async (_url, _init) => {
      callCount++;
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "call-1",
                      type: "function",
                      function: {
                        name: "propose_mutation",
                        arguments: JSON.stringify({
                          summary: "Log $5.00 coffee",
                          payload: {
                            action: "create_transaction",
                            data: {
                              accountId: "acc-checking",
                              type: "RealExpense",
                              amountCents: 500,
                              category: "Discretionary",
                              description: "Coffee",
                              occurredOn: "2026-12-15",
                            },
                          },
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: "assistant",
                content: "Propuesta creada para tu aprobación ($5.00 en café).",
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const aiService = new AiChatService(
      { ...env, auditService: new AuditService(env.handle, env.ledgerService) },
      { baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:7b" },
      mockFetch,
    );

    const res = await aiService.chat({
      messages: [{ role: "user", content: "Registra $5 de café" }],
      locale: "es",
    });

    expect(res.toolsUsed).toEqual(["propose_mutation"]);
    expect(res.stagedProposalIds).toHaveLength(1);
    expect(res.reply).toContain("Propuesta creada");
  });

  test("AiChatService normalizes partial propose_mutation calls (missing accountId, ISO date, amountDollars, inferred transfer target)", async () => {
    let callCount = 0;
    const mockFetch = (async () => {
      callCount++;
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "tc-income",
                      type: "function",
                      function: {
                        name: "propose_mutation",
                        arguments: JSON.stringify({
                          summary: "Vacaciones + Décimo ($1,377.17)",
                          payload: {
                            action: "create_transaction",
                            data: {
                              type: "Income",
                              amountDollars: 1377.17,
                              description: "Vacaciones + Décimo",
                              occurredOn: "2026-12-15T15:00:00Z",
                            },
                          },
                        }),
                      },
                    },
                    {
                      id: "tc-cc-transfer",
                      type: "function",
                      function: {
                        name: "propose_mutation",
                        arguments: JSON.stringify({
                          summary: "Abono Tarjeta de Crédito ($181.13)",
                          payload: {
                            action: "create_transaction",
                            data: {
                              accountId: "acc-credit",
                              type: "Transfer",
                              amountCents: -18113,
                              description: "Abono Tarjeta de Crédito",
                            },
                          },
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: "assistant",
                content: "Movimientos tentativos creados en la campana de notificaciones.",
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const aiService = new AiChatService(
      { ...env, auditService: new AuditService(env.handle, env.ledgerService) },
      { baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:7b" },
      mockFetch,
    );

    const res = await aiService.chat({
      messages: [{ role: "user", content: "Registra vacaciones y abono a tarjeta" }],
      locale: "es",
    });

    expect(res.stagedProposalIds).toHaveLength(2);
    const pending = env.proposalService.listProposals("pending");
    expect(pending.length).toBeGreaterThanOrEqual(2);
    const ccProposalId = res.stagedProposalIds[1];
    if (!ccProposalId) throw new Error("Missing credit card proposal ID");
    const approved = env.proposalService.approveProposal(ccProposalId);
    expect(approved.committedTransactionId).toBeTruthy();
  });
});
