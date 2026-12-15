import crypto from "node:crypto";
import { toAiPayload } from "../core/ai-payload";
import { type CivilDate, type PayCycleId, formatCivilDate } from "../core/calendar";
import { cents, formatUsd } from "../core/money";
import {
  type AiChatRequest,
  type AiConfigUpdate,
  CreateProposalInputSchema,
  QueryTransactionsFilterSchema,
} from "../core/schemas";
import type { AuditService } from "./audit-service";
import type { ProposalService } from "./proposal-service";
import type { QueryProjectionService } from "./query-projection-service";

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
      name: "list_accounts",
      description:
        "Returns all accounts and cards with their internal id, human name, type (Checking, Savings, CreditCard), last4, and formatted USD balance. Call this whenever you need to list accounts for the user or resolve an account by name.",
      parameters: { type: "object", properties: {} },
    },
  },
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
        "Stages a tentative movement (transaction, obligation payment, or credit card reconciliation) for explicit user approval in the Notification Bell. Never mutates balances directly. Always provide integer amountCents (e.g., $181.13 = 18113) or amountDollars (e.g., 181.13).",
      parameters: {
        type: "object",
        required: ["summary"],
        properties: {
          idempotencyKey: { type: "string" },
          summary: {
            type: "string",
            description:
              "Short human-readable summary (e.g. 'Vacation + Decimo income ($1,377.17)')",
          },
          payload: {
            type: "object",
            description:
              "Preferred structured payload: { action: 'create_transaction', data: { accountId, type: 'Income'|'RealExpense'|'Transfer', amountCents, category, description, occurredOn: 'YYYY-MM-DD', counterpartyAccountId? } } or { action: 'pay_obligation', obligationId, data: { actualCents, paidOn: 'YYYY-MM-DD', accountId, counterpartyAccountId? } }",
            properties: {
              action: {
                type: "string",
                enum: ["create_transaction", "pay_obligation", "reconcile_credit_card"],
              },
              obligationId: { type: "string" },
              data: {
                type: "object",
                properties: {
                  accountId: { type: "string" },
                  counterpartyAccountId: { type: "string" },
                  type: {
                    type: "string",
                    enum: ["Income", "RealExpense", "Transfer", "ReconciliationAdjustment"],
                  },
                  amountCents: { type: "integer" },
                  amountDollars: { type: "number" },
                  actualCents: { type: "integer" },
                  category: { type: "string" },
                  description: { type: "string" },
                  occurredOn: { type: "string", description: "Civil date YYYY-MM-DD" },
                  paidOn: { type: "string", description: "Civil date YYYY-MM-DD" },
                },
              },
            },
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
    private readonly auditService?: AuditService,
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

  private forAi<T>(data: T) {
    return toAiPayload(data, { redactPii: this.config.redactPii });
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

  private normalizeCivilDate(raw: unknown, fallback: CivilDate): CivilDate {
    if (typeof raw === "string") {
      const match = raw.match(/\d{4}-\d{2}-\d{2}/);
      if (match) return match[0] as CivilDate;
    }
    return fallback;
  }

  private normalizeCents(rawCents: unknown, rawDollars: unknown): number | undefined {
    if (typeof rawCents === "number" && Number.isFinite(rawCents)) {
      if (!Number.isInteger(rawCents)) {
        return Math.round(Math.abs(rawCents) * 100);
      }
      return Math.abs(rawCents);
    }
    if (typeof rawDollars === "number" && Number.isFinite(rawDollars)) {
      return Math.round(Math.abs(rawDollars) * 100);
    }
    return undefined;
  }

  private resolveAccountId(
    raw: unknown,
    accounts: Array<{ id: string; type: string; name: string; last4?: string | null }>,
    fallbackId: string,
  ): string {
    if (typeof raw !== "string" || raw.trim().length === 0) return fallbackId;
    const trimmed = raw.trim();
    const byId = accounts.find((a) => a.id === trimmed);
    if (byId) return byId.id;
    const lower = trimmed.toLowerCase();
    const byNameOrLast4 = accounts.find(
      (a) =>
        a.name.toLowerCase().includes(lower) ||
        lower.includes(a.name.toLowerCase()) ||
        (a.last4 && lower.includes(a.last4)),
    );
    return byNameOrLast4?.id ?? fallbackId;
  }

  private normalizeProposalPayload(
    args: Record<string, unknown>,
    summary: string,
    today: CivilDate,
    accounts: Array<{ id: string; type: string; name: string; last4?: string | null }>,
  ): unknown {
    const checkingId = accounts.find((a) => a.type === "Checking")?.id ?? "acc-checking";
    const savingsId = accounts.find((a) => a.type === "Savings")?.id ?? "acc-savings";
    const creditId = accounts.find((a) => a.type === "CreditCard")?.id ?? "acc-credit";

    const rawPayload = (args.payload as Record<string, unknown> | undefined) ?? args;
    const action = typeof rawPayload.action === "string" ? rawPayload.action : "create_transaction";
    const rawData =
      (rawPayload.data as Record<string, unknown> | undefined) ??
      (rawPayload as Record<string, unknown>);

    if (action === "pay_obligation") {
      const obligationId =
        (typeof rawPayload.obligationId === "string" ? rawPayload.obligationId : undefined) ??
        (typeof rawData.obligationId === "string" ? rawData.obligationId : undefined);
      const actualCents = this.normalizeCents(
        rawData.actualCents ?? rawData.amountCents,
        rawData.amountDollars ?? rawData.amount,
      );
      return {
        action: "pay_obligation",
        obligationId,
        data: {
          actualCents,
          paidOn: this.normalizeCivilDate(rawData.paidOn ?? rawData.occurredOn, today),
          accountId:
            typeof rawData.accountId === "string" && rawData.accountId.length > 0
              ? rawData.accountId
              : checkingId,
          counterpartyAccountId:
            typeof rawData.counterpartyAccountId === "string" &&
            rawData.counterpartyAccountId.length > 0
              ? rawData.counterpartyAccountId
              : undefined,
          notes: typeof rawData.notes === "string" ? rawData.notes : undefined,
        },
      };
    }

    if (action === "reconcile_credit_card") {
      return {
        action: "reconcile_credit_card",
        data: {
          accountId:
            typeof rawData.accountId === "string" && rawData.accountId.length > 0
              ? rawData.accountId
              : creditId,
          statementClosingDate: this.normalizeCivilDate(rawData.statementClosingDate, today),
          actualStatementDebtCents: this.normalizeCents(
            rawData.actualStatementDebtCents ?? rawData.amountCents,
            rawData.amountDollars ?? rawData.amount,
          ),
          notes: typeof rawData.notes === "string" ? rawData.notes : undefined,
        },
      };
    }

    const description =
      typeof rawData.description === "string" && rawData.description.trim().length > 0
        ? rawData.description.trim()
        : summary;
    const txType =
      rawData.type === "Income" ||
      rawData.type === "RealExpense" ||
      rawData.type === "Transfer" ||
      rawData.type === "ReconciliationAdjustment"
        ? rawData.type
        : "RealExpense";
    let accountId = this.resolveAccountId(rawData.accountId, accounts, checkingId);

    let counterpartyAccountId =
      typeof rawData.counterpartyAccountId === "string" &&
      rawData.counterpartyAccountId.trim().length > 0
        ? this.resolveAccountId(rawData.counterpartyAccountId, accounts, savingsId)
        : undefined;

    if (txType === "Transfer") {
      const hint = `${summary} ${description} ${String(rawData.category ?? "")}`.toLowerCase();
      const inferredTarget =
        hint.includes("tarjeta") || hint.includes("credit") || hint.includes("card")
          ? creditId
          : savingsId;

      if (!counterpartyAccountId) {
        counterpartyAccountId = inferredTarget;
      }

      if (accountId === counterpartyAccountId) {
        if (accountId === checkingId) {
          counterpartyAccountId = inferredTarget;
        } else {
          // Model passed destination account (e.g. acc-credit or acc-savings) as source:
          // transfer originates from Checking and targets that destination account.
          counterpartyAccountId = accountId;
          accountId = checkingId;
        }
      }
    }

    const amountCents = this.normalizeCents(
      rawData.amountCents ?? rawData.amount_cents,
      rawData.amountDollars ?? rawData.amount,
    );

    return {
      action: "create_transaction",
      data: {
        accountId,
        counterpartyAccountId: txType === "Transfer" ? counterpartyAccountId : undefined,
        type: txType,
        amountCents,
        category:
          typeof rawData.category === "string" && rawData.category.trim().length > 0
            ? rawData.category.trim()
            : txType === "Income"
              ? "Payroll"
              : txType === "Transfer"
                ? "Savings"
                : "General",
        description,
        occurredOn: this.normalizeCivilDate(rawData.occurredOn ?? rawData.date, today),
      },
    };
  }

  private executeTool(
    name: string,
    rawArgs: string,
    stagedProposalIds: string[],
    today: CivilDate,
    accounts: Array<{
      id: string;
      type: string;
      name: string;
      last4?: string | null;
      balanceCents: number;
    }>,
  ): string {
    const args = rawArgs ? (JSON.parse(rawArgs) as Record<string, unknown>) : {};
    const usd = (amount: number) => formatUsd(cents(amount));
    if (name === "list_accounts") {
      return JSON.stringify({
        accounts: accounts.map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type,
          last4: a.last4 ?? null,
          balanceCents: a.balanceCents,
          formattedBalanceUsd: usd(a.balanceCents),
        })),
      });
    }
    if (name === "get_cycle_summary") {
      const data = this.queryService.getCycleSummary({
        payCycleId: args.payCycleId as PayCycleId | undefined,
        today: args.today as CivilDate | undefined,
        redactPii: this.config.redactPii,
        forAi: true,
      });
      const enriched = {
        ...data,
        formattedUsd: {
          freeCash: usd(data.summary.freeCashCents),
          availableChecking: usd(data.summary.availableCheckingCents),
          dailyAllowance: usd(data.summary.dailyAllowanceCents),
          unpaidCommitted: usd(data.summary.unpaidCommittedCents),
          priorCycleUnpaid: usd(data.summary.priorCycleUnpaidCents),
          quarantined: usd(data.summary.quarantinedCents),
          accounts: Object.fromEntries(data.accounts.map((a) => [a.id, usd(a.balanceCents)])),
        },
      };
      return JSON.stringify(this.forAi(enriched));
    }
    if (name === "get_projection") {
      const data = this.queryService.getProjection({
        cyclesCount: typeof args.cyclesCount === "number" ? args.cyclesCount : 6,
      });
      return JSON.stringify(this.forAi(data));
    }
    if (name === "get_leak_report") {
      return JSON.stringify(this.forAi(this.queryService.getLeakReport()));
    }
    if (name === "query_transactions") {
      const filter = QueryTransactionsFilterSchema.parse(args);
      return JSON.stringify(this.forAi(this.queryService.queryTransactions(filter)));
    }
    if (name === "propose_mutation") {
      const summary =
        typeof args.summary === "string" && args.summary.trim().length > 0
          ? args.summary.trim()
          : "Staged transaction";
      const normalizedPayload = this.normalizeProposalPayload(args, summary, today, accounts);
      const parsed = CreateProposalInputSchema.parse({
        idempotencyKey:
          typeof args.idempotencyKey === "string" && args.idempotencyKey.length >= 4
            ? args.idempotencyKey
            : `chat-${crypto.randomUUID()}`,
        source: "ai",
        modelId: this.config.model,
        summary,
        payload: normalizedPayload,
      });
      const res = this.proposalService.createProposal(parsed);
      stagedProposalIds.push(res.proposal.id);

      // Check for potential duplicates in recent ledger transactions
      let potentialDuplicates: Array<{
        id: string;
        occurredOn: string;
        amountCents: number;
        description: string;
        type: string;
      }> = [];
      if (parsed.payload.action === "create_transaction") {
        const targetAmt = Math.abs(parsed.payload.data.amountCents);
        const targetDate = parsed.payload.data.occurredOn;
        const recent = this.queryService.queryTransactions({ limit: 50, offset: 0 }).items;
        potentialDuplicates = recent
          .filter((tx) => Math.abs(tx.amountCents) === targetAmt && tx.occurredOn === targetDate)
          .slice(0, 5)
          .map((tx) => ({
            id: tx.id,
            occurredOn: tx.occurredOn,
            amountCents: tx.amountCents,
            description: tx.description,
            type: tx.type,
          }));
      }

      return JSON.stringify(potentialDuplicates.length > 0 ? { ...res, potentialDuplicates } : res);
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

    const today = formatCivilDate(new Date());
    const liveCycle = this.queryService.getCycleSummary({
      today,
      redactPii: this.config.redactPii,
      forAi: true,
    });
    const accountsSummary = liveCycle.accounts
      .map(
        (a) =>
          `- id="${a.id}" | name="${a.name}" | type=${a.type}${a.last4 ? ` | last4=${a.last4}` : ""}`,
      )
      .join("\n");

    const systemPrompt = [
      "You are Agatha's financial assistant for Panama semi-monthly (Q15/Q30, USD/PAB 1:1) personal finance management.",
      `Current Panama civil date (today): ${today}. Active cycle: ${liveCycle.payCycleId}.`,
      `Available accounts in Agatha:\n${accountsSummary}`,
      "ACCOUNT SELECTION RULES (MANDATORY):",
      "1. NEVER ask the user for an internal account ID (such as 'acc-credit' or 'acc-checking'). Users do not know internal IDs.",
      "2. If only ONE account of the requested type exists (for example, only one CreditCard account), use its ID automatically without asking, and mention its human name in your reply.",
      "3. If MULTIPLE accounts of the requested type exist and it is ambiguous which one the user meant, list the available accounts by their human name and last4 (never ask for raw IDs) and ask the user to pick by name.",
      "4. Always call the provided tools (list_accounts, get_cycle_summary, query_transactions, propose_mutation) — never invent numbers.",
      "5. CRITICAL MONEY UNIT RULE: Every field ending in 'Cents' is integer cents (1/100 USD). Divide by 100 before presenting (e.g., -54496 cents = -$544.96, NEVER -$54,496.00). Prefer reading formattedUsd.",
      "6. DUPLICATE PROTECTION (MANDATORY): BEFORE calling propose_mutation, ALWAYS call query_transactions first to check if a transaction with the same amount/date/purpose already exists. If a matching or very similar movement already exists, DO NOT call propose_mutation yet — ask the user first whether it is a duplicate or a separate distinct movement.",
      "7. When the user confirms or reports a new (non-duplicate) payment, expense, income, transfer, or credit card reconciliation, call propose_mutation using the resolved account IDs and today's date (YYYY-MM-DD) when no date is given.",
      "8. Never claim a balance was updated directly: tell the user the tentative movements were staged for approval in the top-bar Notification Bell.",
      langInstruction,
    ].join("\n");

    const history: OpenAiMessage[] = [
      { role: "system", content: systemPrompt },
      ...request.messages.map((m) => ({ role: m.role, content: m.content })),
    ];

    const toolsUsed: string[] = [];
    const stagedProposalIds: string[] = [];

    for (let step = 0; step < 6; step++) {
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
          let parsedArgs: unknown = call.function.arguments;
          try {
            parsedArgs = call.function.arguments ? JSON.parse(call.function.arguments) : {};
          } catch {
            // keep raw string if malformed JSON
          }
          try {
            toolResult = this.executeTool(
              call.function.name,
              call.function.arguments,
              stagedProposalIds,
              today,
              liveCycle.accounts,
            );
            this.auditService?.record({
              actor: `ai:${this.config.model}`,
              action: `ai_tool:${call.function.name}`,
              outcome: "ok",
              entityType: "ai_tool",
              entityId: call.id,
              details: { args: parsedArgs, stagedCount: stagedProposalIds.length },
            });
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : "Tool execution failed";
            toolResult = JSON.stringify({ error: errMsg });
            this.auditService?.record({
              actor: `ai:${this.config.model}`,
              action: `ai_tool:${call.function.name}`,
              outcome: "error",
              entityType: "ai_tool",
              entityId: call.id,
              details: { args: parsedArgs },
              errorCode: "AI_TOOL_ERROR",
              errorMessage: errMsg,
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
