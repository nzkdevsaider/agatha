import { describe, expect, test } from "bun:test";
import { createAgathaApp } from "../../src/server/routes";
import { AiChatService } from "../../src/services/ai-chat-service";
import { AuditService } from "../../src/services/audit-service";
import { createTestEnv } from "../helpers/test-env";

describe("AuditService & /api/audit traceability for human, AI, and system actions", () => {
  test("records successes, errors, AI tool calls, and redacts secrets", async () => {
    const env = createTestEnv();
    try {
      const auditService = new AuditService(env.handle, env.ledgerService);

      // Secret redaction check
      auditService.record({
        actor: "user:ui",
        action: "ai_config:update",
        outcome: "ok",
        entityType: "config",
        details: { model: "qwen2.5:7b", apiKey: "sk-super-secret-key", token: "bearer-123" },
      });

      const secretEvents = auditService.query({ actionPrefix: "ai_config" });
      expect(secretEvents.items).toHaveLength(1);
      expect(secretEvents.items[0]?.detailsJson).toContain("[REDACTED]");
      expect(secretEvents.items[0]?.detailsJson).not.toContain("sk-super-secret-key");
      expect(secretEvents.items[0]?.detailsJson).not.toContain("bearer-123");

      // AI tool call success + error audit logging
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
                        id: "tc-list",
                        type: "function",
                        function: { name: "list_accounts", arguments: "{}" },
                      },
                      {
                        id: "tc-bad",
                        type: "function",
                        function: {
                          name: "propose_mutation",
                          arguments: JSON.stringify({
                            summary: "Broken proposal without amount",
                            payload: {
                              action: "create_transaction",
                              data: { type: "RealExpense" },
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
            choices: [{ message: { role: "assistant", content: "Done." } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }) as unknown as typeof fetch;

      const aiChatService = new AiChatService(
        env.queryService,
        env.proposalService,
        env.catalogService,
        { baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:7b" },
        mockFetch,
        auditService,
      );

      await aiChatService.chat({
        messages: [{ role: "user", content: "Check accounts" }],
        locale: "en",
      });

      const app = createAgathaApp({
        handle: env.handle,
        ledgerService: env.ledgerService,
        queryService: env.queryService,
        proposalService: env.proposalService,
        receiptStore: env.receiptStore,
        auditService,
        aiChatService,
        dataDir: env.dataDir,
        backupDir: env.backupDir,
        captureToken: "audit-secret",
      });

      // Trigger an HTTP error (invalid rule payload) and confirm it is audited
      const badRule = await app.request("/api/rules/carryover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "" }),
      });
      expect(badRule.status).toBe(400);

      // Query /api/audit filtered by outcome=error
      const errRes = await app.request("/api/audit?outcome=error");
      expect(errRes.status).toBe(200);
      const errBody = (await errRes.json()) as {
        items: Array<{ actor: string; action: string; outcome: string; errorCode: string | null }>;
      };
      expect(errBody.items.some((e) => e.action === "ai_tool:propose_mutation")).toBe(true);
      expect(errBody.items.some((e) => e.action === "POST /api/rules/carryover")).toBe(true);

      // Query /api/audit filtered by actor=ai
      const aiRes = await app.request("/api/audit?actor=ai");
      expect(aiRes.status).toBe(200);
      const aiBody = (await aiRes.json()) as { items: Array<{ action: string; outcome: string }> };
      expect(
        aiBody.items.some((e) => e.action === "ai_tool:list_accounts" && e.outcome === "ok"),
      ).toBe(true);

      // Proxied GET /api/audit without token is blocked by AuthGuard (403)
      const blocked = await app.request("/api/audit", {
        headers: { "CF-Connecting-IP": "1.2.3.4" },
      });
      expect(blocked.status).toBe(403);
    } finally {
      env.cleanup();
    }
  });
});
