import { z } from "zod";
import type { CivilDate, PayCycleId } from "../core/calendar";
import { cents, formatUsd } from "../core/money";
import { CivilDateSchema, PayCycleIdSchema, QueryTransactionsFilterSchema } from "../core/schemas";
import type { CatalogService } from "./catalog-service";
import type { ProposalService } from "./proposal-service";
import type { QueryProjectionService } from "./query-projection-service";

export interface AiReadTool {
  name: string;
  description: string;
  input: z.ZodRawShape;
  execute: (args: unknown) => unknown;
}

function readTool<S extends z.ZodRawShape>(
  name: string,
  description: string,
  input: S,
  run: (args: z.output<z.ZodObject<S>>) => unknown,
): AiReadTool {
  const schema = z.object(input);
  return { name, description, input, execute: (args) => run(schema.parse(args ?? {})) };
}

const usd = (amount: number) => formatUsd(cents(amount));

const cycleInput = {
  payCycleId: PayCycleIdSchema.optional(),
  today: CivilDateSchema.optional(),
};

export function createAiReadTools(deps: {
  queryService: QueryProjectionService;
  proposalService: ProposalService;
  catalogService: CatalogService;
}): AiReadTool[] {
  const cycleSummary = (args: { payCycleId?: string; today?: string }) =>
    deps.queryService.getCycleSummary({
      payCycleId: args.payCycleId as PayCycleId | undefined,
      today: args.today as CivilDate | undefined,
      forAi: true,
    });

  return [
    readTool(
      "list_accounts",
      "Returns every account and card with its internal id, name, type (Checking, Savings, CreditCard), last4 and balance. Use it to resolve an account by name.",
      {},
      () => ({
        accounts: deps.catalogService.listAccounts().map((account) => ({
          id: account.id,
          name: account.name,
          type: account.type,
          bank: account.bank,
          last4: account.last4,
          balanceCents: account.balanceCents,
          formattedBalanceUsd: usd(account.balanceCents),
          dueDay: account.dueDay,
          closingDay: account.closingDay,
        })),
      }),
    ),
    readTool(
      "get_cycle_summary",
      "Returns the semi-monthly cycle summary: free cash, daily allowance, balances, obligations, carryover quarantine, credit cards and leaks.",
      cycleInput,
      (args) => {
        const data = cycleSummary(args);
        return {
          ...data,
          formattedUsd: {
            freeCash: usd(data.summary.freeCashCents),
            availableChecking: usd(data.summary.availableCheckingCents),
            dailyAllowance: usd(data.summary.dailyAllowanceCents),
            unpaidCommitted: usd(data.summary.unpaidCommittedCents),
            priorCycleUnpaid: usd(data.summary.priorCycleUnpaidCents),
            quarantined: usd(data.summary.quarantinedCents),
          },
        };
      },
    ),
    readTool(
      "get_projection",
      "Returns rolling semi-monthly cash-flow projections (1 to 24 cycles).",
      {
        startCycleId: PayCycleIdSchema.optional(),
        cyclesCount: z.number().int().min(1).max(24).default(6),
        today: CivilDateSchema.optional(),
      },
      ({ startCycleId, cyclesCount, today }) =>
        deps.queryService.getProjection({
          startCycleId: startCycleId as PayCycleId | undefined,
          cyclesCount,
          today: today as CivilDate | undefined,
        }),
    ),
    readTool(
      "get_leak_report",
      "Returns spending leaks for a cycle: bill creep, statement variance and missing receipts.",
      cycleInput,
      ({ payCycleId, today }) =>
        deps.queryService.getLeakReport({
          payCycleId: payCycleId as PayCycleId | undefined,
          today: today as CivilDate | undefined,
        }),
    ),
    readTool(
      "query_transactions",
      "Returns ledger transactions, newest first, at most 50 per page. Filter by cycle, account, type, date range (from, to) or text (q).",
      QueryTransactionsFilterSchema.shape,
      (filter) => deps.queryService.queryTransactions(filter),
    ),
    readTool(
      "list_obligations",
      "Returns the cycle's obligations, unpaid obligations from earlier cycles and tentative movements waiting for the user's review.",
      cycleInput,
      (args) => {
        const data = cycleSummary(args);
        return {
          payCycleId: data.payCycleId,
          obligations: data.obligations,
          pendingPreviousObligations: data.pendingPreviousObligations,
          tentativeMovements: deps.queryService.getPendingTentativeMovements(data.today, 25),
        };
      },
    ),
    readTool("list_templates", "Returns the recurring obligation templates.", {}, () => ({
      templates: deps.catalogService.listTemplates(),
    })),
    readTool(
      "list_cards",
      "Returns credit and debit cards with their id, kind, network, last4, linked account and balance. Credit cards include closing day, due day and current debt. Use the id to filter transactions by card.",
      {},
      () => ({
        cards: deps.catalogService.listCards().map((card) => ({
          id: card.id,
          kind: card.kind,
          name: card.name,
          network: card.network,
          bank: card.bank,
          last4: card.last4,
          accountId: card.accountId,
          isActive: card.isActive,
          balanceCents: card.balanceCents,
          formattedBalanceUsd: usd(card.balanceCents),
          credit: card.credit,
        })),
      }),
    ),
    readTool(
      "list_subscriptions",
      "Returns subscriptions with their amount, cadence, due day and the card or account they are charged to. Use the id to filter transactions by subscription.",
      {},
      () => ({ subscriptions: deps.catalogService.listSubscriptions() }),
    ),
    readTool("list_rules", "Returns the carryover rules.", {}, () => ({
      rules: deps.catalogService.listCarryoverRules(),
    })),
    readTool(
      "list_proposals",
      "Returns staged proposals, newest first, with their status (pending, approved, rejected). Use it to check whether the user approved a proposal.",
      {
        status: z.enum(["pending", "approved", "rejected"]).optional(),
        limit: z.number().int().min(1).max(50).default(20),
      },
      ({ status, limit }) => ({
        proposals: deps.proposalService
          .listProposals(status, limit)
          .map(({ payloadJson, ...proposal }) => proposal),
      }),
    ),
  ];
}
