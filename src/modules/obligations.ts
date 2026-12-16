import { z } from "zod";
import {
  type CivilDate,
  type PayCycleId,
  formatCivilDate,
  getPayCycleForDate,
} from "../core/calendar";
import { isUnpaidObligationStatus } from "../core/cycles";
import { buildCardNotifications, buildObligationNotifications } from "../core/notifications";
import { ObligationHistoryQuerySchema } from "../core/schemas";
import { type AgathaModule, cycleInput, moduleTool, usd } from "./types";

export const obligationsModule: AgathaModule = {
  id: "obligations",
  settings: [
    { key: "obligations.prepareLeadDays", type: "number", default: 3, min: 0, max: 15 },
    { key: "obligations.expiringLeadDays", type: "number", default: 1, min: 0, max: 10 },
  ],
  notifications:
    ({ queryService, catalogService, settingsService }) =>
    (today) => {
      const payCycleId = getPayCycleForDate(today);
      const unpaid = [
        ...queryService.ensureCycleObligations(payCycleId, today),
        ...queryService.getPendingPreviousObligations(payCycleId, today, 200).items,
      ].filter((obligation) => isUnpaidObligationStatus(obligation.status));
      return [
        ...buildObligationNotifications({
          today,
          prepareLeadDays: settingsService.get<number>("obligations.prepareLeadDays"),
          expiringLeadDays: settingsService.get<number>("obligations.expiringLeadDays"),
          obligations: unpaid,
          tentativeMovements: queryService.getPendingTentativeMovements(today, 200),
        }),
        ...buildCardNotifications(today, catalogService.listCards()),
      ];
    },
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
    moduleTool(
      "list_obligation_history",
      "Returns every obligation, paid or not, across past and current cycles, newest due date first. Filter by due date range, payCycleId or status; use limit and offset to paginate.",
      {
        ...ObligationHistoryQuerySchema.shape,
        limit: z.coerce.number().int().min(1).max(25).default(10),
      },
      (args) =>
        queryService.getObligationHistory(
          args,
          (args.today ?? formatCivilDate(new Date())) as CivilDate,
        ),
    ),
    moduleTool("list_templates", "Returns the recurring obligation templates.", {}, () => ({
      templates: catalogService.listTemplates(),
    })),
    moduleTool(
      "list_cards",
      "Returns credit and debit cards with their id, label (bank and last4), optional description, kind, network, linked account, balance and whether it is expired. Credit cards include closing day, due day, current debt, credit limit and whether the debt is over the limit. Use the id to filter transactions by card.",
      {},
      () => ({
        cards: catalogService.listCards().map((card) => ({
          id: card.id,
          kind: card.kind,
          label: card.label,
          description: card.description,
          isExpired: card.isExpired,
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
