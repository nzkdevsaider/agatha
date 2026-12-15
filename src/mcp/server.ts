import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ZodError, z } from "zod";
import { toAiPayload } from "../core/ai-payload";
import type { CivilDate, PayCycleId } from "../core/calendar";
import { DomainError } from "../core/errors";
import { cents } from "../core/money";
import {
  CivilDateSchema,
  CreateProposalRequestSchema,
  PayCycleIdSchema,
  QueryTransactionsFilterSchema,
} from "../core/schemas";
import { openAgathaDb } from "../db/client";
import { loadSeedConfig, seedAgathaDb } from "../db/seed";
import { createAiReadTools } from "../services/ai-read-tools";
import { AuditService } from "../services/audit-service";
import { CatalogService } from "../services/catalog-service";
import { LedgerService } from "../services/ledger-service";
import { ProposalService } from "../services/proposal-service";
import { QueryProjectionService } from "../services/query-projection-service";

export function createAgathaMcpServer(deps: {
  queryService: QueryProjectionService;
  proposalService: ProposalService;
  catalogService: CatalogService;
  auditService?: AuditService;
  redactPii?: boolean;
}): McpServer {
  const redactPii = deps.redactPii ?? process.env.AGATHA_AI_REDACT_PII !== "false";

  const audited =
    <A>(name: string, handler: (args: A) => unknown) =>
    async (args: A) => {
      const record = (outcome: "ok" | "error", error?: { code: string; message: string }) =>
        deps.auditService?.record({
          actor: "ai:mcp",
          action: `mcp_tool:${name}`,
          outcome,
          entityType: "mcp_tool",
          details: { args },
          errorCode: error?.code,
          errorMessage: error?.message,
        });
      try {
        const data = handler(args);
        record("ok");
        return {
          content: [
            { type: "text" as const, text: JSON.stringify(toAiPayload(data, { redactPii })) },
          ],
        };
      } catch (err) {
        const error =
          err instanceof DomainError
            ? { code: err.code, message: err.message }
            : err instanceof ZodError
              ? { code: "VALIDATION_ERROR", message: err.message }
              : null;
        record("error", error ?? { code: "INTERNAL_ERROR", message: String(err) });
        if (!error) throw err;
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: JSON.stringify({ error: error.code, message: error.message }),
            },
          ],
        };
      }
    };

  const server = new McpServer({
    name: "agatha-finance",
    version: "0.1.0",
  });

  for (const tool of createAiReadTools(deps)) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.input },
      audited(tool.name, (args: unknown) => tool.execute(args)),
    );
  }

  server.registerTool(
    "propose_mutation",
    {
      description:
        "Stages a Zod-validated ledger mutation proposal for human approval. Never mutates balances directly.",
      inputSchema: CreateProposalRequestSchema.shape,
    },
    audited("propose_mutation", (args) =>
      deps.proposalService.createProposal({
        ...CreateProposalRequestSchema.parse(args),
        source: "ai",
      }),
    ),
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

  const auditService = new AuditService(handle, ledgerService);
  const catalogService = new CatalogService(handle, ledgerService, auditService);
  const server = createAgathaMcpServer({
    queryService,
    proposalService,
    catalogService,
    auditService,
  });
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
