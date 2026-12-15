import crypto from "node:crypto";
import type { CivilDate, PayCycleId } from "../core/calendar";
import {
  type AiChatRequest,
  type AiConfigUpdate,
  CreateProposalInputSchema,
  QueryTransactionsFilterSchema,
} from "../core/schemas";
import type { ProposalService } from "./proposal-service";
import { type QueryProjectionService, enforcePayloadBudget } from "./query-projection-service";

export interface AiRuntimeConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
  redactPii: boolean;
}

export interface AiPublicConfig {
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  redactPii: boolean;
}

interface OpenAiToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

interface OpenAiMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_call_id?: string;
  tool_calls?: OpenAiToolCall[];
}

const AGATHA_TOOLS = [
  {
    type: "function",
    function: {
      name: "get_cycle_summary",
      description:
        "Returns deterministic semi-monthly cycle summary, balances, obligations, carryover quarantine, credit card info, and leaks.",
      parameters: {
        type: "object",
        properties: {
          payCycleId: { type: "string", description: "Optional YYYY-MM-Q15 or YYYY-MM-Q30" },
          today: { type: "string", description: "Optional civil date YYYY-MM-DD" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_projection",
      description: "Returns rolling semi-monthly cash-flow projections (1 to 24 cycles).",
      parameters: {
        type: "object",
        properties: {
          cyclesCount: { type: "integer", minimum: 1, maximum: 24 },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_leak_report",
      description:
        "Returns active spending leaks, bill creep, statement variance, and missing receipts.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "query_transactions",
      description: "Returns bounded paginated ledger transactions (max 50).",
      parameters: {
        type: "object",
        properties: {
          payCycleId: { type: "string" },
          type: {
            type: "string",
            enum: ["Income", "RealExpense", "Transfer", "ReconciliationAdjustment"],
          },
          limit: { type: "integer", minimum: 1, maximum: 50 },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_mutation",
      description:
        "Stages a transaction, bill payment, or reconciliation proposal for explicit user approval. Never mutates balances directly.",
      parameters: {
        type: "object",
        required: ["summary", "payload"],
        properties: {
          idempotencyKey: { type: "string" },
          summary: { type: "string" },
          payload: {
            type: "object",
            description:
              "Discriminated union: { action: 'create_transaction', data: { accountId, type, amountCents, category, description, occurredOn, counterpartyAccountId? } }",
          },
        },
      },
    },
  },
] as const;

export class AiChatService {
  private config: AiRuntimeConfig;

  constructor(
    private readonly queryService: QueryProjectionService,
    private readonly proposalService: ProposalService,
    initialConfig?: Partial<AiRuntimeConfig>,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.config = {
      baseUrl: (
        initialConfig?.baseUrl ??
        process.env.AGATHA_AI_BASE_URL ??
        "http://127.0.0.1:11434/v1"
      ).replace(/\/+$/, ""),
      model: initialConfig?.model ?? process.env.AGATHA_AI_MODEL ?? "qwen2.5:7b",
      apiKey: initialConfig?.apiKey ?? process.env.AGATHA_AI_API_KEY ?? "",
      redactPii: initialConfig?.redactPii ?? process.env.AGATHA_AI_REDACT_PII !== "false",
    };
  }

  getPublicConfig(): AiPublicConfig {
    return {
      baseUrl: this.config.baseUrl,
      model: this.config.model,
      hasApiKey: this.config.apiKey.length > 0,
      redactPii: this.config.redactPii,
    };
  }

  updateConfig(patch: AiConfigUpdate): AiPublicConfig {
    if (patch.baseUrl !== undefined) {
      this.config.baseUrl = patch.baseUrl.replace(/\/+$/, "");
    }
    if (patch.model !== undefined) {
      this.config.model = patch.model;
    }
    if (patch.apiKey !== undefined) {
      this.config.apiKey = patch.apiKey;
    }
    if (patch.redactPii !== undefined) {
      this.config.redactPii = patch.redactPii;
    }
    return this.getPublicConfig();
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.config.apiKey) {
      headers.Authorization = `Bearer ${this.config.apiKey}`;
    }
    return headers;
  }

  async testConnection(): Promise<{
    ok: boolean;
    baseUrl: string;
    model: string;
    availableModels: string[];
    error?: string;
  }> {
    try {
      const res = await this.fetchImpl(`${this.config.baseUrl}/models`, {
        method: "GET",
        headers: this.buildHeaders(),
      });
      if (!res.ok) {
        return {
          ok: false,
          baseUrl: this.config.baseUrl,
          model: this.config.model,
          availableModels: [],
          error: `HTTP ${res.status}`,
        };
      }
      const json = (await res.json()) as { data?: Array<{ id: string }> };
      const availableModels = (json.data ?? []).map((m) => m.id).slice(0, 20);
      return {
        ok: true,
        baseUrl: this.config.baseUrl,
        model: this.config.model,
        availableModels,
      };
    } catch (err) {
      return {
        ok: false,
        baseUrl: this.config.baseUrl,
        model: this.config.model,
        availableModels: [],
        error: err instanceof Error ? err.message : "Connection failed",
      };
    }
  }

  private executeTool(name: string, rawArgs: string, stagedProposalIds: string[]): string {
    const args = rawArgs ? (JSON.parse(rawArgs) as Record<string, unknown>) : {};
    if (name === "get_cycle_summary") {
      const data = this.queryService.getCycleSummary({
        payCycleId: args.payCycleId as PayCycleId | undefined,
        today: args.today as CivilDate | undefined,
        redactPii: this.config.redactPii,
      });
      return JSON.stringify(enforcePayloadBudget(data));
    }
    if (name === "get_projection") {
      const data = this.queryService.getProjection({
        cyclesCount: typeof args.cyclesCount === "number" ? args.cyclesCount : 6,
      });
      return JSON.stringify(enforcePayloadBudget(data));
    }
    if (name === "get_leak_report") {
      return JSON.stringify(enforcePayloadBudget(this.queryService.getLeakReport()));
    }
    if (name === "query_transactions") {
      const filter = QueryTransactionsFilterSchema.parse(args);
      return JSON.stringify(enforcePayloadBudget(this.queryService.queryTransactions(filter)));
    }
    if (name === "propose_mutation") {
      const parsed = CreateProposalInputSchema.parse({
        idempotencyKey:
          typeof args.idempotencyKey === "string" && args.idempotencyKey.length >= 4
            ? args.idempotencyKey
            : `chat-${crypto.randomUUID()}`,
        source: "ai",
        modelId: this.config.model,
        summary: args.summary,
        payload: args.payload,
      });
      const res = this.proposalService.createProposal(parsed);
      stagedProposalIds.push(res.proposal.id);
      return JSON.stringify(res);
    }
    return JSON.stringify({ error: `Unknown tool: ${name}` });
  }

  async chat(request: AiChatRequest): Promise<{
    reply: string;
    toolsUsed: string[];
    stagedProposalIds: string[];
  }> {
    const langInstruction =
      request.locale === "es"
        ? "Reply in clear, concise, professional Spanish."
        : "Reply in clear, concise English.";

    const systemPrompt = [
      "You are Agatha's financial assistant for Panama semi-monthly (Q15/Q30, USD/PAB 1:1) personal finance management.",
      "Always call the provided tools to read real balances, leaks, and forecasts — never invent numbers.",
      "Never claim a balance was updated directly: use propose_mutation so the user can approve it in Agatha's approval queue.",
      "Amounts in tools are integer cents (e.g., 10366 = $103.66). Convert to USD when presenting to the user.",
      langInstruction,
    ].join(" ");

    const history: OpenAiMessage[] = [
      { role: "system", content: systemPrompt },
      ...request.messages.map((m) => ({ role: m.role, content: m.content })),
    ];

    const toolsUsed: string[] = [];
    const stagedProposalIds: string[] = [];

    for (let step = 0; step < 4; step++) {
      const res = await this.fetchImpl(`${this.config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: this.buildHeaders(),
        body: JSON.stringify({
          model: this.config.model,
          messages: history,
          tools: AGATHA_TOOLS,
          tool_choice: "auto",
          temperature: 0.2,
        }),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`AI provider error (${res.status}): ${text.slice(0, 200)}`);
      }

      const json = (await res.json()) as {
        choices?: Array<{ message?: OpenAiMessage }>;
      };
      const assistantMsg = json.choices?.[0]?.message;
      if (!assistantMsg) {
        throw new Error("AI provider returned an empty response");
      }

      if (assistantMsg.tool_calls && assistantMsg.tool_calls.length > 0) {
        history.push(assistantMsg);
        for (const call of assistantMsg.tool_calls) {
          toolsUsed.push(call.function.name);
          let toolResult: string;
          try {
            toolResult = this.executeTool(
              call.function.name,
              call.function.arguments,
              stagedProposalIds,
            );
          } catch (err) {
            toolResult = JSON.stringify({
              error: err instanceof Error ? err.message : "Tool execution failed",
            });
          }
          history.push({
            role: "tool",
            tool_call_id: call.id,
            content: toolResult,
          });
        }
        continue;
      }

      return {
        reply: assistantMsg.content ?? "",
        toolsUsed,
        stagedProposalIds,
      };
    }

    return {
      reply:
        request.locale === "es"
          ? "Se alcanzó el límite de llamadas a herramientas para este turno."
          : "Reached tool-call limit for this turn.",
      toolsUsed,
      stagedProposalIds,
    };
  }
}
