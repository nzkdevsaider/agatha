import { z } from "zod";
import { type CivilDate, type PayCycleId, formatCivilDate } from "../core/calendar";
import {
  DashboardWidgetSchema,
  SECTION_IDS,
  describeDatasetCatalog,
  describeMetricCatalog,
} from "../core/dashboard";
import { CivilDateSchema, PayCycleIdSchema } from "../core/schemas";
import { DashboardService } from "../services/dashboard-service";
import { type AgathaModule, cycleInput, moduleTool, usd } from "./types";

export const missionModule: AgathaModule = {
  id: "mission",
  tools: ({ queryService, settingsService }) => {
    const dashboardService = new DashboardService(queryService, settingsService);
    return [
      moduleTool(
        "describe_dashboard",
        "Returns what the dashboard shows right now: every widget in order with its kind, title, whether its formula is verified, and an explanation (formula with real values substituted, meaning of each symbol, data sources and items). Call it whenever the user asks what something on the dashboard is or where a number comes from, and before changing the layout.",
        { today: CivilDateSchema.optional() },
        ({ today }) =>
          dashboardService.describe((today ?? formatCivilDate(new Date())) as CivilDate),
      ),
      moduleTool(
        "set_dashboard_layout",
        `Replaces the whole dashboard layout (applied immediately, the user can undo). Widgets render in order on a 12-column grid; span is the width (1-12). Kinds: metric {id, kind:"metric", metric, span} with metric one of:\n${describeMetricCatalog()}\nchart {id, kind:"chart", title?, dataset, spec, span, height 120-600} where spec is a Vega-Lite spec WITHOUT data, datasets, url or href (rows come from the dataset; money fields are USD numbers), datasets:\n${describeDatasetCatalog()}\nsection {id, kind:"section", section, span} with section one of ${SECTION_IDS.join(", ")}. Ids: lowercase letters, digits, dashes, unique. Call describe_dashboard first and keep the widgets the user did not ask to change. Write chart titles in the user's language.`,
        { widgets: z.array(DashboardWidgetSchema).min(1).max(24) },
        (layout) => dashboardService.setLayout(layout, "ai"),
      ),
      moduleTool("undo_dashboard_layout", "Restores the previous dashboard layout.", {}, () =>
        dashboardService.undo(),
      ),
      moduleTool(
        "reset_dashboard_layout",
        "Restores the default dashboard layout (undoable).",
        {},
        () => dashboardService.reset("ai"),
      ),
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
    ];
  },
};
