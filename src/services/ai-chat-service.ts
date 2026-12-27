import crypto from "node:crypto";
import { z } from "zod";
import { toAiPayload } from "../core/ai-payload";
import { type CivilDate, type PayCycleId, formatCivilDate } from "../core/calendar";
import { lastFourDigits } from "../core/credit-card";
import { CURRENCY_KEY, resolveCurrency } from "../core/currency";
import {
  DUPLICATES_NOTE,
  type Movement,
  duplicateWindow,
  findDuplicates,
  withoutReversed,
} from "../core/duplicates";
import { invalid } from "../core/errors";
import type { Locale } from "../core/locales";
import { cents } from "../core/money";
import {
  type AiChatRequest,
  type AiConfigUpdate,
  type AiProvider,
  AiProviderSchema,
  CreateProposalInputSchema,
  type CreateTransactionInput,
  type ProposalPayload,
  QueryTransactionsFilterSchema,
} from "../core/schemas";
import { createModuleTools } from "../modules/registry";
import type { ModuleDeps, ModuleTool } from "../modules/types";
import { toProviderImage } from "./ai-images";
import { type AiModelInfo, describeOllamaModel, listModels } from "./ai-models";
import type { AuditService } from "./audit-service";
import type { ProposalService } from "./proposal-service";
import type { QueryProjectionService } from "./query-projection-service";
import type { SettingsService } from "./settings-service";

export interface AiRuntimeConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
  redactPii: boolean;
}

interface AiProfile {
  baseUrl: string;
  model: string;
  apiKey: string;
}

interface StoredAiConnection {
  provider: AiProvider;
  redactPii: boolean;
  profiles: Partial<Record<AiProvider, AiProfile>>;
}

const AI_CONNECTION_KEY = "ai.connection";

function withSupportedProvider(stored: StoredAiConnection): StoredAiConnection {
  const profiles = Object.fromEntries(
    Object.entries(stored.profiles).filter(
      ([provider]) => AiProviderSchema.safeParse(provider).success,
    ),
  ) as StoredAiConnection["profiles"];
  if (AiProviderSchema.safeParse(stored.provider).success) return { ...stored, profiles };
  const active = stored.profiles[stored.provider];
  return { ...stored, provider: "custom", profiles: { ...profiles, custom: active } };
}

const MAX_TOOL_STEPS = 10;

const MAX_REPLY_TOKENS = 4096;

const MAX_IMAGE_REPLY_TOKENS = 8192;

const IMAGE_RULES = [
  "IMAGE RULES (MANDATORY): the attached images show movements from a bank or card history.",
  "Transcribe every readable row and stage them all with ONE propose_mutation call (action 'create_transactions', at most 50 rows), using the date, amount and type shown.",
  "Never invent or guess a row you cannot read; say which ones you could not read.",
  "Screenshots may overlap: list a row that appears in two of them only once.",
  "If it is unclear which account the history belongs to, ask before staging.",
  "Agatha removes already registered movements from the proposal and shows them to the user; do not list them. Set allowDuplicates only when the user asks in a later message to register them anyway.",
].join(" ");

export interface SkippedDuplicate extends Movement {
  match: { description: string; occurredOn: string; pending: boolean };
}

type OpenAiReply = OpenAiMessage & { content: string | null };

interface ImageTurn {
  canForce: boolean;
  skipped: SkippedDuplicate[];
}

const toMovements = (input: CreateTransactionInput): Array<Movement & { type: string }> => {
  const { accountId, counterpartyAccountId, type, description, occurredOn } = input;
  const magnitude = Math.abs(input.amountCents);
  const source = {
    accountId,
    amountCents: type === "Income" ? magnitude : -magnitude,
    type,
    description,
    occurredOn,
  };
  if (type !== "Transfer" || !counterpartyAccountId) return [source];
  return [source, { ...source, accountId: counterpartyAccountId, amountCents: magnitude }];
};

const toolError = (content: string) => {
  const parsed = JSON.parse(content) as { error?: unknown };
  return typeof parsed.error === "string" ? parsed.error : null;
};

const NOTHING_STAGED: Record<Locale, string> = {
  es: "No se preparó ningún cambio",
  en: "Nothing was staged",
};

const TRUNCATED_REPLY: Record<Locale, string> = {
  es: "Ups, la respuesta quedó muy larga y se cortó. Pide menos cambios a la vez.",
  en: "Oops, that reply got too long and was cut off. Ask for fewer changes at a time.",
};

const REPLY_LANGUAGE: Record<Locale, string> = {
  es: "Reply in brief, relaxed and friendly Spanish, addressing the user as tú, never usted or vos. No emojis. Keep amounts and deletions literal.",
  en: "Reply in brief, relaxed and friendly English with contractions. No emojis. Keep amounts and deletions literal.",
};

const nothingStagedNotice = (locale: Locale, error?: string) => {
  const notice = NOTHING_STAGED[locale];
  return error ? `${notice}: ${error}` : `${notice}.`;
};

const STAGED_CLAIM =
  /aprobaci|aprobar|approv|notificaci|notification|campana|bell|visto bueno|your ok\b/i;

const claimsStagedChanges = (reply: string) => STAGED_CLAIM.test(reply);

const UNBACKED_CLAIM_CHALLENGE =
  "You said changes are ready for approval, but no proposal was staged in this turn. If the user asked for a change, call the matching propose_* tool now. Otherwise answer without mentioning approval.";

const truncatedReply = (locale: Locale) => TRUNCATED_REPLY[locale];

const CHAT_DIRECT_WRITE_TOOLS = new Set(["create_category", "set_transaction_category"]);

export interface StagedProposal {
  id: string;
  summary: string;
}

function stagedProposalOf(result: unknown, summary: unknown): StagedProposal | null {
  if (typeof result !== "object" || result === null || !("stagedProposalId" in result)) {
    return null;
  }
  const id = (result as { stagedProposalId: unknown }).stagedProposalId;
  if (typeof id !== "string") return null;
  return { id, summary: typeof summary === "string" ? summary : "" };
}

export interface AiPublicConfig {
  provider: AiProvider;
  profiles: Partial<Record<AiProvider, { baseUrl: string; model: string; hasApiKey: boolean }>>;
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
  content:
    | string
    | null
    | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
  tool_call_id?: string;
  tool_calls?: OpenAiToolCall[];
}

const PROPOSE_MUTATION_TOOL = {
  type: "function",
  function: {
    name: "propose_mutation",
    description:
      "Stages a tentative movement (transaction, obligation payment, or credit card reconciliation) for explicit user approval in the Notification Bell. Never mutates balances directly. Several transactions reported together go in ONE call with action 'create_transactions' so the user approves them once. Always provide integer amountCents (e.g., 181.13 = 18113) or amountDollars (e.g., 181.13).",
    parameters: {
      type: "object",
      required: ["summary"],
      properties: {
        idempotencyKey: { type: "string" },
        allowDuplicates: {
          type: "boolean",
          description:
            "Only when the user explicitly asks to register movements reported as already registered.",
        },
        summary: {
          type: "string",
          description: "Short human-readable summary (e.g. 'Vacation + bonus income (1,377.17)')",
        },
        payload: {
          type: "object",
          description:
            "Preferred structured payload: { action: 'create_transaction', data: { accountId, type: 'Income'|'RealExpense'|'Transfer', amountCents, category, description, occurredOn: 'YYYY-MM-DD', counterpartyAccountId? } } or, for two or more transactions, { action: 'create_transactions', data: { transactions: [ <create_transaction data>, ... ] } } or { action: 'pay_obligation', obligationId, data: { actualCents, paidOn: 'YYYY-MM-DD', accountId, counterpartyAccountId? } }",
          properties: {
            action: {
              type: "string",
              enum: [
                "create_transaction",
                "create_transactions",
                "pay_obligation",
                "reconcile_credit_card",
              ],
            },
            obligationId: { type: "string" },
            data: {
              type: "object",
              properties: {
                transactions: { type: "array", items: { type: "object" } },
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
};

function toGeminiCompatibleSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toGeminiCompatibleSchema);
  if (!schema || typeof schema !== "object") return schema;
  const node: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    node[key === "oneOf" ? "anyOf" : key] = toGeminiCompatibleSchema(value);
  }
  for (const [exclusive, bound] of [
    ["exclusiveMinimum", "minimum"],
    ["exclusiveMaximum", "maximum"],
  ] as const) {
    if (typeof node[exclusive] !== "boolean") continue;
    if (node[exclusive] && typeof node[bound] === "number") {
      node[exclusive] = node[bound];
      delete node[bound];
    } else {
      delete node[exclusive];
    }
  }
  return node;
}

export class AiChatService {
  private config: AiRuntimeConfig;
  private readonly readTools: ModuleTool[];
  private readonly toolDefinitions: unknown[];
  private readonly queryService: QueryProjectionService;
  private readonly proposalService: ProposalService;
  private readonly auditService: AuditService;
  private readonly settingsService: SettingsService;
  private provider: AiProvider;
  private profiles: Partial<Record<AiProvider, AiProfile>>;

  constructor(
    deps: ModuleDeps,
    initialConfig?: Partial<AiRuntimeConfig>,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.queryService = deps.queryService;
    this.proposalService = deps.proposalService;
    this.auditService = deps.auditService;
    this.settingsService = deps.settingsService;
    this.readTools = createModuleTools(deps).filter(
      (tool) => !CHAT_DIRECT_WRITE_TOOLS.has(tool.name),
    );
    this.toolDefinitions = [
      ...this.readTools.map((tool) => ({
        type: "function",
        function: {
          name: tool.name,
          description: tool.description,
          parameters: toGeminiCompatibleSchema(
            z.toJSONSchema(z.object(tool.input), {
              target: "openapi-3.0",
              io: "input",
              unrepresentable: "any",
            }),
          ),
        },
      })),
      PROPOSE_MUTATION_TOOL,
    ];
    const saved = deps.settingsService.read(AI_CONNECTION_KEY) as StoredAiConnection | undefined;
    const stored = saved && withSupportedProvider(saved);
    const active = stored?.profiles[stored.provider];
    this.provider = stored?.provider ?? (process.env.AGATHA_AI_BASE_URL ? "custom" : "ollama");
    this.profiles = stored?.profiles ?? {};
    this.config = {
      baseUrl: (
        initialConfig?.baseUrl ??
        active?.baseUrl ??
        process.env.AGATHA_AI_BASE_URL ??
        "http://127.0.0.1:11434/v1"
      ).replace(/\/+$/, ""),
      model: initialConfig?.model ?? active?.model ?? process.env.AGATHA_AI_MODEL ?? "qwen2.5:7b",
      apiKey: initialConfig?.apiKey ?? active?.apiKey ?? process.env.AGATHA_AI_API_KEY ?? "",
      redactPii:
        initialConfig?.redactPii ??
        stored?.redactPii ??
        process.env.AGATHA_AI_REDACT_PII !== "false",
    };
  }

  private forAi<T>(data: T) {
    return toAiPayload(data, { redactPii: this.config.redactPii });
  }

  getPublicConfig(): AiPublicConfig {
    return {
      provider: this.provider,
      profiles: Object.fromEntries(
        Object.entries(this.profiles).map(([provider, profile]) => [
          provider,
          { baseUrl: profile.baseUrl, model: profile.model, hasApiKey: profile.apiKey.length > 0 },
        ]),
      ),
      baseUrl: this.config.baseUrl,
      model: this.config.model,
      hasApiKey: this.config.apiKey.length > 0,
      redactPii: this.config.redactPii,
    };
  }

  updateConfig(patch: AiConfigUpdate): AiPublicConfig {
    if (patch.provider !== undefined && patch.provider !== this.provider) {
      this.provider = patch.provider;
      const saved = this.profiles[patch.provider];
      this.config.baseUrl = saved?.baseUrl ?? this.config.baseUrl;
      this.config.model = saved?.model ?? this.config.model;
      this.config.apiKey = saved?.apiKey ?? "";
    }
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
    this.profiles[this.provider] = {
      baseUrl: this.config.baseUrl,
      model: this.config.model,
      apiKey: this.config.apiKey,
    };
    this.settingsService.write(AI_CONNECTION_KEY, {
      provider: this.provider,
      redactPii: this.config.redactPii,
      profiles: this.profiles,
    } satisfies StoredAiConnection);
    return this.getPublicConfig();
  }

  private buildHeaders(apiKey = this.config.apiKey): Record<string, string> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    return headers;
  }

  async listModels(draft: AiConfigUpdate = {}): Promise<{ items: AiModelInfo[]; error?: string }> {
    const provider = draft.provider ?? this.provider;
    try {
      const items = await listModels({ provider, ...this.resolveDraft(draft) }, this.fetchImpl);
      return { items };
    } catch (err) {
      return { items: [], error: err instanceof Error ? err.message : "Connection failed" };
    }
  }

  async capabilities(): Promise<{ provider: AiProvider; vision: boolean | null }> {
    const { provider } = this;
    if (provider === "gemini") {
      return { provider, vision: this.config.model.startsWith("gemini-") ? true : null };
    }
    if (provider === "custom") return { provider, vision: null };
    try {
      const { vision } = await describeOllamaModel(this.fetchImpl, this.config, this.config.model);
      return { provider, vision };
    } catch {
      return { provider, vision: null };
    }
  }

  private resolveDraft(draft: AiConfigUpdate): AiProfile {
    const provider = draft.provider ?? this.provider;
    const saved = provider === this.provider ? this.config : this.profiles[provider];
    return {
      baseUrl: (draft.baseUrl ?? saved?.baseUrl ?? this.config.baseUrl).replace(/\/+$/, ""),
      model: draft.model ?? saved?.model ?? this.config.model,
      apiKey: draft.apiKey || saved?.apiKey || "",
    };
  }

  async testConnection(draft: AiConfigUpdate = {}): Promise<{
    ok: boolean;
    baseUrl: string;
    model: string;
    availableModels: string[];
    error?: string;
  }> {
    const { baseUrl, model, apiKey } = this.resolveDraft(draft);
    try {
      const res = await this.fetchImpl(`${baseUrl}/models`, {
        method: "GET",
        headers: this.buildHeaders(apiKey),
      });
      if (!res.ok) {
        return { ok: false, baseUrl, model, availableModels: [], error: `HTTP ${res.status}` };
      }
      const json = (await res.json()) as { data?: Array<{ id: string }> };
      const availableModels = (json.data ?? []).map((m) => m.id).slice(0, 20);
      return { ok: true, baseUrl, model, availableModels };
    } catch (err) {
      return {
        ok: false,
        baseUrl,
        model,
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
    accounts: Array<{ id: string; type: string; name: string; accountNumber?: string | null }>,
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
        lower.includes(lastFourDigits(a.accountNumber) ?? a.id.toLowerCase()),
    );
    return byNameOrLast4?.id ?? fallbackId;
  }

  private normalizeProposalPayload(
    args: Record<string, unknown>,
    summary: string,
    today: CivilDate,
    accounts: Array<{ id: string; type: string; name: string; accountNumber?: string | null }>,
  ): unknown {
    const checkingId = accounts.find((a) => a.type === "Checking")?.id ?? "acc-checking";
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

    if (action === "create_transactions") {
      const rawTransactions = Array.isArray(rawData.transactions) ? rawData.transactions : [];
      return {
        action: "create_transactions",
        data: {
          transactions: rawTransactions.map((rawTransaction) =>
            this.normalizeTransactionData(
              rawTransaction as Record<string, unknown>,
              summary,
              today,
              accounts,
            ),
          ),
        },
      };
    }

    return {
      action: "create_transaction",
      data: this.normalizeTransactionData(rawData, summary, today, accounts),
    };
  }

  private normalizeTransactionData(
    rawData: Record<string, unknown>,
    summary: string,
    today: CivilDate,
    accounts: Array<{ id: string; type: string; name: string; accountNumber?: string | null }>,
  ) {
    const checkingId = accounts.find((a) => a.type === "Checking")?.id ?? "acc-checking";
    const savingsId = accounts.find((a) => a.type === "Savings")?.id ?? "acc-savings";
    const creditId = accounts.find((a) => a.type === "CreditCard")?.id ?? "acc-credit";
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
        if (accountId === creditId) {
          counterpartyAccountId = creditId;
          accountId = checkingId;
        }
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
    };
  }

  private registeredMovements(accountId: string, range: { from: string; to: string }) {
    const page = { accountId, limit: 500, offset: 0 };
    const inRange = this.queryService.queryTransactions({ ...page, ...range }).items;
    const reversals = this.queryService.queryTransactions({
      ...page,
      type: "ReconciliationAdjustment",
    }).items;
    return withoutReversed([
      ...inRange.filter((tx) => tx.type !== "ReconciliationAdjustment"),
      ...reversals,
    ]).map((tx) => ({ ...tx, pending: false }));
  }

  private pendingMovements() {
    return this.proposalService
      .listProposals("pending")
      .filter((proposal) => proposal.source === "ai")
      .flatMap(({ payload, summary }) => {
        if (payload.action === "create_transaction") return toMovements(payload.data);
        if (payload.action === "create_transactions") {
          return payload.data.transactions.flatMap(toMovements);
        }
        if (payload.action !== "pay_obligation") return [];
        const { accountId, actualCents, paidOn } = payload.data;
        return [{ accountId, amountCents: -actualCents, occurredOn: paidOn, description: summary }];
      })
      .map((movement) => ({ ...movement, pending: true }));
  }

  private withoutDuplicates(payload: ProposalPayload): {
    payload: ProposalPayload | null;
    skipped: SkippedDuplicate[];
  } {
    if (payload.action !== "create_transaction" && payload.action !== "create_transactions") {
      return { payload, skipped: [] };
    }
    const transactions =
      payload.action === "create_transaction" ? [payload.data] : payload.data.transactions;
    const candidates = transactions.flatMap((transaction) =>
      toMovements(transaction)
        .slice(0, 1)
        .map((movement) => ({ ...movement, transaction })),
    );
    const range = duplicateWindow(transactions.map((transaction) => transaction.occurredOn));
    const existing = [
      ...[...new Set(candidates.map((candidate) => candidate.accountId))].flatMap((accountId) =>
        this.registeredMovements(accountId, range),
      ),
      ...this.pendingMovements(),
    ];
    const { fresh, duplicates } = findDuplicates(candidates, existing);
    if (duplicates.length === 0) return { payload, skipped: [] };
    return {
      payload:
        fresh.length === 0
          ? null
          : {
              action: "create_transactions",
              data: { transactions: fresh.map((candidate) => candidate.transaction) },
            },
      skipped: duplicates.map(({ candidate, match }) => ({
        accountId: candidate.accountId,
        amountCents: candidate.amountCents,
        occurredOn: candidate.occurredOn,
        description: candidate.description,
        match: {
          description: match.description,
          occurredOn: match.occurredOn,
          pending: match.pending,
        },
      })),
    };
  }

  private executeTool(
    name: string,
    rawArgs: string,
    stagedProposals: StagedProposal[],
    today: CivilDate,
    accounts: Array<{
      id: string;
      type: string;
      name: string;
      accountNumber?: string | null;
      balanceCents: number;
    }>,
    imageTurn?: ImageTurn,
  ): string {
    const args = rawArgs ? (JSON.parse(rawArgs) as Record<string, unknown>) : {};
    const readTool = this.readTools.find((tool) => tool.name === name);
    if (readTool) {
      const result = readTool.execute(args);
      const staged = stagedProposalOf(result, args.summary);
      if (staged) stagedProposals.push(staged);
      return JSON.stringify(this.forAi(result));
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
      const forced = args.allowDuplicates === true && imageTurn?.canForce === true;
      if (imageTurn && !forced) {
        const { payload, skipped } = this.withoutDuplicates(parsed.payload);
        imageTurn.skipped.push(...skipped);
        if (!payload) {
          return JSON.stringify(
            this.forAi({
              stagedProposalId: null,
              skippedDuplicates: skipped,
              note: "Every movement is already registered, so nothing was staged.",
            }),
          );
        }
        parsed.payload = payload;
      }
      const res = this.proposalService.createProposal(parsed);
      stagedProposals.push({ id: res.proposal.id, summary });

      // Check for potential duplicates in recent ledger transactions
      let potentialDuplicates: Array<{
        id: string;
        occurredOn: string;
        amountCents: number;
        description: string;
        type: string;
      }> = [];
      const stagedTransactions =
        parsed.payload.action === "create_transaction"
          ? [parsed.payload.data]
          : parsed.payload.action === "create_transactions"
            ? parsed.payload.data.transactions
            : [];
      if (stagedTransactions.length > 0 && (!imageTurn || forced)) {
        const recent = this.queryService.queryTransactions({ limit: 50, offset: 0 }).items;
        potentialDuplicates = recent
          .filter((tx) =>
            stagedTransactions.some(
              (staged) =>
                Math.abs(tx.amountCents) === Math.abs(staged.amountCents) &&
                tx.occurredOn === staged.occurredOn,
            ),
          )
          .slice(0, 5)
          .map((tx) => ({
            id: tx.id,
            occurredOn: tx.occurredOn,
            amountCents: tx.amountCents,
            description: tx.description,
            type: tx.type,
          }));
      }

      return JSON.stringify(
        this.forAi(potentialDuplicates.length > 0 ? { ...res, potentialDuplicates } : res),
      );
    }
    return JSON.stringify({ error: `Unknown tool: ${name}` });
  }

  private async requestCompletion(
    history: OpenAiMessage[],
    toolChoice: "auto" | "none",
    signal?: AbortSignal,
  ): Promise<OpenAiReply> {
    const res = await this.fetchImpl(`${this.config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: this.buildHeaders(),
      signal,
      body: JSON.stringify({
        model: this.config.model,
        messages: history,
        tools: this.toolDefinitions,
        tool_choice: toolChoice,
        temperature: 0.2,
        max_tokens: history.some((message) => Array.isArray(message.content))
          ? MAX_IMAGE_REPLY_TOKENS
          : MAX_REPLY_TOKENS,
        ...(this.provider === "ollama" ? { reasoning_effort: "none" } : {}),
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`AI provider error (${res.status}): ${text.slice(0, 200)}`);
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: OpenAiReply; finish_reason?: string }>;
    };
    const choice = json.choices?.[0];
    const assistantMsg = choice?.message;
    if (!assistantMsg) {
      throw new Error("AI provider returned an empty response");
    }
    signal?.throwIfAborted();
    const truncated = choice.finish_reason === "length";
    const text = assistantMsg.content?.trimEnd() ?? "";
    if (truncated && text !== "") return { ...assistantMsg, content: `${text}…` };
    if (truncated && !assistantMsg.tool_calls?.length) return { ...assistantMsg, content: null };
    return assistantMsg;
  }

  async chat(
    request: AiChatRequest,
    signal?: AbortSignal,
  ): Promise<{
    reply: string;
    toolsUsed: string[];
    stagedProposalIds: string[];
    stagedProposals: StagedProposal[];
    skippedDuplicates: SkippedDuplicate[];
  }> {
    const hasImages = request.messages.some((m) => m.role === "user" && m.images?.length);
    if (hasImages && this.provider === "ollama") {
      const { vision } = await this.capabilities();
      if (vision === false) {
        throw invalid("MODEL_WITHOUT_VISION", "The selected model does not accept images");
      }
    }
    const lastReply = [...request.messages].reverse().find((m) => m.role === "assistant");
    const imageTurn: ImageTurn | undefined =
      hasImages || request.messages.some((m) => m.hadImages)
        ? {
            canForce:
              !request.messages.at(-1)?.images?.length &&
              Boolean(lastReply?.content.includes(DUPLICATES_NOTE)),
            skipped: [],
          }
        : undefined;

    const langInstruction = REPLY_LANGUAGE[request.locale];

    const today = formatCivilDate(new Date());
    const currency = resolveCurrency(this.settingsService.read(CURRENCY_KEY));
    const liveCycle = this.queryService.getCycleSummary({
      today,
      redactPii: this.config.redactPii,
      forAi: true,
    });
    const accountsSummary = liveCycle.accounts
      .map(
        (a) =>
          `- id="${a.id}" | name="${a.name}" | type=${a.type}${a.accountNumber ? ` | accountEnding=${a.accountNumber}` : ""}`,
      )
      .join("\n");

    const systemPrompt = [
      `You are Agatha's financial assistant. Every amount is in ${currency}.`,
      `Current civil date (today): ${today}. Active cycle: ${liveCycle.payCycleId}.`,
      `Available accounts in Agatha:\n${accountsSummary}`,
      "ACCOUNT SELECTION RULES (MANDATORY):",
      "1. NEVER ask the user for an internal account ID (such as 'acc-credit' or 'acc-checking'). Users do not know internal IDs.",
      "2. If only ONE account of the requested type exists (for example, only one CreditCard account), use its ID automatically without asking, and mention its human name in your reply.",
      "3. If MULTIPLE accounts of the requested type exist and it is ambiguous which one the user meant, list the available accounts by their human name and account ending (never ask for raw IDs) and ask the user to pick by name.",
      "4. Always call the provided tools (list_accounts, get_cycle_summary, query_transactions, propose_mutation) — never invent numbers.",
      `5. CRITICAL MONEY UNIT RULE: Every field ending in 'Cents' is an integer count of hundredths of one ${currency} unit. Divide by 100 before presenting (e.g., -54496 cents = -544.96 ${currency}, NEVER -54,496.00). Prefer reading the formatted fields.`,
      "6. DUPLICATE PROTECTION (MANDATORY): BEFORE calling propose_mutation, ALWAYS call query_transactions first to check if a transaction with the same amount/date/purpose already exists. If a matching or very similar movement already exists, DO NOT call propose_mutation yet — ask the user first whether it is a duplicate or a separate distinct movement.",
      "7. When the user confirms or reports a new (non-duplicate) payment, expense, income, transfer, or credit card reconciliation, call propose_mutation using the resolved account IDs and today's date (YYYY-MM-DD) when no date is given. When the user reports two or more transactions at once, stage them all with ONE propose_mutation call (action 'create_transactions'), never one call per transaction.",
      "8. Never claim a balance was updated directly: tell the user the tentative movements were staged for approval in the top-bar Notification Bell.",
      "9. CATEGORIES: call list_categories and query_transactions, infer the most suitable category for each movement from its description and counterparty, and stage every change with ONE propose_category_changes call: 'renames' renames an existing category by its categoryId (its movements follow it, never create a new category to rename one; renaming into a name that already exists merges both and deletes the old one, use it for duplicates such as an English category and its Spanish copy) and 'assignments' sets a transaction's category (reuse an existing name when one fits; a new short name is created on approval). This only changes labels, never amounts.",
      '10. NEVER ask for permission in plain text before a change ("¿Procedo?"). Stage it right away with propose_mutation, propose_category_changes or propose_account_changes: the user sees Approve/Reject buttons in the chat and in Notifications. Then tell the user in one sentence that it is ready for approval.',
      "REPLY STYLE (MANDATORY): answer in at most two short sentences. Do not list or repeat the staged changes (the user sees them in the approval card), do not explain your plan or your reasoning, and use a table or a list only when the user asks for data.",
      "11. Batch tool calls: request every independent tool call of a step together in the same response.",
      "12. ACCOUNTS AND BANKS: to create an account (checking, savings or credit card), edit one (name, bank, accountNumber, due/closing day, interest) or create/rename a bank, call list_accounts and list_banks, then stage every change with ONE propose_account_changes call. Opening balances are integer cents.",
      "13. DASHBOARD: when the user asks what something on screen is or where a number comes from, call describe_dashboard and explain the formula, each symbol and its data sources with the real values. To reshape the dashboard (add, remove, reorder or resize widgets, create Vega-Lite charts, or change what a card shows) call describe_dashboard, then set_dashboard_layout with only the widgets to add or change (the rest stay as they are; delete only what the user explicitly asks, through remove); When the user asks a card to show other figures or lines, replace it with a custom card that keeps its id, built from the customCards catalog; never claim a card cannot be changed before trying a custom card. undo_dashboard_layout and reset_dashboard_layout revert it. Layout changes apply immediately, so just tell the user what changed. If the catalog cannot express part of what the user asked (a condition, a filter, a format), say which part you could not do; never stand in for it with an element that always shows and claim the card behaves as asked.",
      "14. SPENDING QUESTIONS: when the user asks whether they can afford something, how much to spend or how to budget an amount, call check_spending with that amount (without an amount, call get_cycle_summary and get_projection). Judge only by its numbers: free cash after the purchase, the recomputed daily allowance and the next cycles' projected free cash. Obligations with fundedSeparately=true are paid from money already set aside in a savings account (coveredBySavings): never count them against free cash. Never invent percentage limits or call a margin small unless the numbers show it. The daily allowance is free cash divided by the remaining days and is recomputed after every expense. If the user says money is set aside for an obligation that Agatha still pays from the main account, tell them to edit that obligation and pick the savings account in 'Paga con'.",
      ...(imageTurn ? [IMAGE_RULES] : []),
      langInstruction,
    ].join("\n");

    const history: OpenAiMessage[] = [
      { role: "system", content: systemPrompt },
      ...(await Promise.all(
        request.messages.map(async (m) => ({
          role: m.role,
          content:
            m.role === "user" && m.images?.length
              ? [
                  { type: "text" as const, text: m.content },
                  ...(
                    await Promise.all(m.images.map(toProviderImage))
                  ).map((url) => ({
                    type: "image_url" as const,
                    image_url: { url },
                  })),
                ]
              : m.content,
        })),
      )),
    ];

    const toolsUsed: string[] = [];
    const stagedProposals: StagedProposal[] = [];
    const proposalErrors: string[] = [];
    let challengedClaim = false;
    const result = (reply: string) => ({
      reply:
        stagedProposals.length === 0 && (proposalErrors.length > 0 || claimsStagedChanges(reply))
          ? `${nothingStagedNotice(request.locale, proposalErrors.at(-1))}\n\n${reply}`
          : reply,
      toolsUsed,
      stagedProposalIds: stagedProposals.map((proposal) => proposal.id),
      stagedProposals,
      skippedDuplicates: imageTurn?.skipped ?? [],
    });

    for (let step = 0; step < MAX_TOOL_STEPS; step++) {
      const assistantMsg = await this.requestCompletion(history, "auto", signal);
      if (!assistantMsg.tool_calls || assistantMsg.tool_calls.length === 0) {
        const reply = assistantMsg.content ?? truncatedReply(request.locale);
        if (!challengedClaim && stagedProposals.length === 0 && claimsStagedChanges(reply)) {
          challengedClaim = true;
          history.push(assistantMsg, { role: "system", content: UNBACKED_CLAIM_CHALLENGE });
          continue;
        }
        return result(reply);
      }
      history.push(assistantMsg);
      for (const call of assistantMsg.tool_calls) {
        const content = this.runToolCall(
          withConversationLocale(call, request.locale),
          stagedProposals,
          today,
          liveCycle.accounts,
          imageTurn,
        );
        const failure = call.function.name.startsWith("propose_") ? toolError(content) : null;
        if (failure) proposalErrors.push(failure);
        history.push({ role: "tool", tool_call_id: call.id, content });
        toolsUsed.push(call.function.name);
      }
    }

    history.push({
      role: "system",
      content:
        "Tool budget for this turn is exhausted. Without calling tools, summarize what you did, what you staged for approval and what is still pending so the user can ask you to continue.",
    });
    const summary = await this.requestCompletion(history, "none", signal);
    return result(summary.content ?? truncatedReply(request.locale));
  }

  private runToolCall(
    call: OpenAiToolCall,
    stagedProposals: StagedProposal[],
    today: CivilDate,
    accounts: Parameters<AiChatService["executeTool"]>[4],
    imageTurn?: ImageTurn,
  ): string {
    let parsedArgs: unknown = call.function.arguments;
    try {
      parsedArgs = call.function.arguments ? JSON.parse(call.function.arguments) : {};
    } catch {}
    try {
      const toolResult = this.executeTool(
        call.function.name,
        call.function.arguments,
        stagedProposals,
        today,
        accounts,
        imageTurn,
      );
      this.auditService.record({
        actor: `ai:${this.config.model}`,
        action: `ai_tool:${call.function.name}`,
        outcome: "ok",
        entityType: "ai_tool",
        entityId: call.id,
        details: { args: parsedArgs, stagedCount: stagedProposals.length },
      });
      return toolResult;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Tool execution failed";
      this.auditService.record({
        actor: `ai:${this.config.model}`,
        action: `ai_tool:${call.function.name}`,
        outcome: "error",
        entityType: "ai_tool",
        entityId: call.id,
        details: { args: parsedArgs },
        errorCode: "AI_TOOL_ERROR",
        errorMessage: errMsg,
      });
      return JSON.stringify({ error: errMsg });
    }
  }
}

const LOCALIZED_TOOLS = new Set(["set_dashboard_layout"]);

function withConversationLocale(call: OpenAiToolCall, locale: Locale): OpenAiToolCall {
  if (!LOCALIZED_TOOLS.has(call.function.name)) return call;
  try {
    const args = call.function.arguments ? JSON.parse(call.function.arguments) : {};
    return {
      ...call,
      function: { ...call.function, arguments: JSON.stringify({ ...args, locale }) },
    };
  } catch {
    return call;
  }
}
