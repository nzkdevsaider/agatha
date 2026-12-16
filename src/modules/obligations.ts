import type { CivilDate, PayCycleId } from "../core/calendar";
import { type AgathaModule, cycleInput, moduleTool, usd } from "./types";

export const obligationsModule: AgathaModule = {
  id: "obligations",
  settings: [
    { key: "obligations.prepareLeadDays", type: "number", default: 3, min: 0, max: 15 },
    { key: "obligations.expiringLeadDays", type: "number", default: 1, min: 0, max: 10 },
  ],
  tools: ({ queryService, catalogService }) => [
    moduleTool(
      "list_obligations",
      "Returns the cycle's obligations, unpaid obligations from earlier cycles and tentative movements waiting for the user's review.",
      cycleInput,
      (args) => {
        const data = queryService.getCycleSummary({
          payCycleId: args.payCycleId as PayCycleId | undefined,
          today: args.today as CivilDate | undefined,
          forAi: true,
        });
        return {
          payCycleId: data.payCycleId,
          obligations: data.obligations,
          pendingPreviousObligations: data.pendingPreviousObligations,
          tentativeMovements: queryService.getPendingTentativeMovements(data.today, 25),
        };
      },
    ),
    moduleTool("list_templates", "Returns the recurring obligation templates.", {}, () => ({
      templates: catalogService.listTemplates(),
    })),
    moduleTool(
      "list_cards",
      "Returns credit and debit cards with their id, kind, network, last4, linked account and balance. Credit cards include closing day, due day and current debt. Use the id to filter transactions by card.",
      {},
      () => ({
        cards: catalogService.listCards().map((card) => ({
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
    moduleTool(
      "list_subscriptions",
      "Returns subscriptions with their amount, cadence, due day and the card or account they are charged to. Use the id to filter transactions by subscription.",
      {},
      () => ({ subscriptions: catalogService.listSubscriptions() }),
    ),
  ],
};
