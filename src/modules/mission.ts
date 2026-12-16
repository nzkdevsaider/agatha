import { z } from "zod";
import type { CivilDate, PayCycleId } from "../core/calendar";
import { CivilDateSchema, PayCycleIdSchema } from "../core/schemas";
import { type AgathaModule, cycleInput, moduleTool, usd } from "./types";

export const missionModule: AgathaModule = {
  id: "mission",
  tools: ({ queryService }) => [
    moduleTool(
      "get_cycle_summary",
      "Returns the semi-monthly cycle summary: free cash, daily allowance, balances, obligations, carryover quarantine, credit cards and leaks.",
      cycleInput,
      (args) => {
        const data = queryService.getCycleSummary({
          payCycleId: args.payCycleId as PayCycleId | undefined,
          today: args.today as CivilDate | undefined,
          forAi: true,
        });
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
    moduleTool(
      "get_projection",
      "Returns rolling semi-monthly cash-flow projections (1 to 24 cycles).",
      {
        startCycleId: PayCycleIdSchema.optional(),
        cyclesCount: z.number().int().min(1).max(24).default(6),
        today: CivilDateSchema.optional(),
      },
      ({ startCycleId, cyclesCount, today }) =>
        queryService.getProjection({
          startCycleId: startCycleId as PayCycleId | undefined,
          cyclesCount,
          today: today as CivilDate | undefined,
        }),
    ),
    moduleTool(
      "get_leak_report",
      "Returns spending leaks for a cycle: bill creep, statement variance and missing receipts.",
      cycleInput,
      ({ payCycleId, today }) =>
        queryService.getLeakReport({
          payCycleId: payCycleId as PayCycleId | undefined,
          today: today as CivilDate | undefined,
        }),
    ),
  ],
};
