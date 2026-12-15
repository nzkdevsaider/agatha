import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { toAiPayload } from "../core/ai-payload";
import type { CivilDate, PayCycleId } from "../core/calendar";
import { cents } from "../core/money";
import {
  CivilDateSchema,
  CreateProposalRequestSchema,
  PayCycleIdSchema,
  QueryTransactionsFilterSchema,
} from "../core/schemas";
import { openAgathaDb } from "../db/client";
import { loadSeedConfig, seedAgathaDb } from "../db/seed";
import { LedgerService } from "../services/ledger-service";
import { ProposalService } from "../services/proposal-service";
import { QueryProjectionService } from "../services/query-projection-service";

export function createAgathaMcpServer(deps: {
  queryService: QueryProjectionService;
  proposalService: ProposalService;
  redactPii?: boolean;
}): McpServer {
  const redactPii = deps.redactPii ?? process.env.AGATHA_AI_REDACT_PII !== "false";

  const server = new McpServer({
    name: "agatha-finance",
    version: "0.1.0",
  });

  server.registerTool(
    "get_cycle_summary",
    {
      description:
        "Returns deterministic semi-monthly cycle summary, account balances, obligations, carryover quarantine, credit card status, and leaks.",
      inputSchema: {
        payCycleId: PayCycleIdSchema.optional(),
        today: CivilDateSchema.optional(),
      },
    },
    async ({ payCycleId, today }) => {
      const data = deps.queryService.getCycleSummary({
        payCycleId: payCycleId as PayCycleId | undefined,
        today: today as CivilDate | undefined,
        forAi: true,
      });
      return {
        content: [{ type: "text", text: JSON.stringify(toAiPayload(data, { redactPii })) }],
      };
    },
  );

  server.registerTool(
    "get_projection",
    {
      description: "Returns rolling semi-monthly cash-flow projections (1 to 24 cycles).",
      inputSchema: {
        startCycleId: PayCycleIdSchema.optional(),
        cyclesCount: z.number().int().min(1).max(24).default(6),
      },
    },
    async ({ startCycleId, cyclesCount }) => {
      const data = deps.queryService.getProjection({
        startCycleId: startCycleId as PayCycleId | undefined,
        cyclesCount,
      });
      return {
        content: [{ type: "text", text: JSON.stringify(toAiPayload(data, { redactPii })) }],
      };
    },
  );

  server.registerTool(
    "get_leak_report",
    {
      description: "Returns deterministic spending leak signals for a cycle.",
      inputSchema: {
        payCycleId: PayCycleIdSchema.optional(),
        today: CivilDateSchema.optional(),
      },
    },
    async ({ payCycleId, today }) => {
      const data = deps.queryService.getLeakReport({
        payCycleId: payCycleId as PayCycleId | undefined,
        today: today as CivilDate | undefined,
      });
      return {
        content: [{ type: "text", text: JSON.stringify(toAiPayload(data, { redactPii })) }],
      };
    },
  );

  server.registerTool(
    "query_transactions",
    {
      description: "Returns bounded paginated ledger transactions (max 50 per page).",
      inputSchema: QueryTransactionsFilterSchema.shape,
    },
    async (args) => {
      const filter = QueryTransactionsFilterSchema.parse(args);
      const data = deps.queryService.queryTransactions(filter);
      return {
        content: [{ type: "text", text: JSON.stringify(toAiPayload(data, { redactPii })) }],
      };
    },
  );

  server.registerTool(
    "propose_mutation",
    {
      description:
        "Stages a Zod-validated ledger mutation proposal for human approval. Never mutates balances directly.",
      inputSchema: CreateProposalRequestSchema.shape,
    },
    async (args) => {
      const parsed = CreateProposalRequestSchema.parse(args);
      const result = deps.proposalService.createProposal({ ...parsed, source: "ai" });
      return {
        content: [{ type: "text", text: JSON.stringify(toAiPayload(result, { redactPii })) }],
      };
    },
  );

  return server;
}

if (import.meta.main) {
  const handle = openAgathaDb();
  seedAgathaDb(handle);
  const ledgerService = new LedgerService(handle);
  const queryService = new QueryProjectionService(handle, ledgerService, {
    expectedNetIncomePerCycleCents: cents(
      loadSeedConfig(process.env.AGATHA_DATA_DIR ?? "./data").expectedBiweeklyNetCents,
    ),
  });
  const proposalService = new ProposalService(handle, ledgerService);

  const server = createAgathaMcpServer({ queryService, proposalService });
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
