import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { type CivilDate, type PayCycleId, formatCivilDate, nextPayCycle } from "../core/calendar";
import { assessSpending, isUnpaidObligationStatus } from "../core/cycles";
import {
  DashboardWidgetSchema,
  SECTION_IDS,
  alwaysShownElements,
  applyWidgetChanges,
  checkChartMarks,
  describeDatasetCatalog,
  describeMetricCatalog,
} from "../core/dashboard";
import { invalid } from "../core/errors";
import { LOCALES } from "../core/locales";
import { cents } from "../core/money";
import { CivilDateSchema, PayCycleIdSchema } from "../core/schemas";
import { CUSTOM_CARD_EXAMPLE, describeWidgetCatalog } from "../core/widget-catalog";
import { DashboardService, widgetName } from "../services/dashboard-service";
import { type AgathaModule, cycleInput, moduleTool, money } from "./types";

const assistantObligation = (obligation: {
  id: string;
  name: string;
  category: string;
  status: string;
  expectedCents: number;
  actualCents: number | null;
  dueDate: string;
  paidOn: string | null;
  hasReceipt: boolean;
  obligationTypeName: string | null;
  accountId: string;
  fundedSeparately?: boolean;
}) => ({
  id: obligation.id,
  name: obligation.name,
  category: obligation.category,
  status: obligation.status,
  expectedCents: obligation.expectedCents,
  actualCents: obligation.actualCents,
  dueDate: obligation.dueDate,
  paidOn: obligation.paidOn,
  hasReceipt: obligation.hasReceipt,
  obligationTypeName: obligation.obligationTypeName,
  paidFromAccountId: obligation.accountId,
  fundedSeparately: obligation.fundedSeparately ?? false,
});

export const dashboardModule: AgathaModule = {
  id: "dashboard",
  tools: ({ queryService, settingsService }) => {
    const dashboardService = new DashboardService(queryService, settingsService);
    return [
      moduleTool(
        "describe_dashboard",
        "Returns what the dashboard shows right now: every widget in order with its kind, title, whether its formula is verified, and an explanation (formula with real values substituted, meaning of each symbol, data sources and items). Call it whenever the user asks what something on the dashboard is or where a number comes from, and before changing the layout.",
        { today: CivilDateSchema.optional() },
        ({ today }) => ({
          ...dashboardService.describe((today ?? formatCivilDate(new Date())) as CivilDate),
          catalog: {
            metrics: describeMetricCatalog(),
            datasets: describeDatasetCatalog(),
            sections: [...SECTION_IDS],
            customCards: describeWidgetCatalog(),
            customCardExample: CUSTOM_CARD_EXAMPLE,
          },
        }),
      ),
      moduleTool(
        "set_dashboard_layout",
        'Adds, changes or removes dashboard widgets (applied immediately, the user can restore earlier versions). Send in widgets ONLY the widgets you add or change: every widget you do not send stays exactly as it is. To change a widget, send it with its current id. To delete widgets, list their ids in remove, and only when the user explicitly asks to delete them. Add exactly the widgets the user asked for (one chart request = one chart widget). Widgets render in order on a 12-column grid; Sizes are automatic: omit span (width, 1-12 columns) and rows (height, 1-6 rows of 168px) and each widget takes the ideal size for its kind. Set span or rows only when the user asks for a specific size, and copy them unchanged for widgets you keep (the user may have resized them by hand). Positions work the same way: x (column 0-11) and y (row from 0) place a widget on the grid; omit them for new widgets so they fill the first free cells, copy them for widgets you keep, and change them only to move a widget. Widgets that overlap are pushed down and empty space above a widget is filled. Pick the form by what the user wants to read: for a list of items with their values (every account or card with its balance, obligations) use a custom card with a Table, not a chart; use a chart only for trends over time or a visual comparison the user asks for. Kinds: metric, custom (a card with a title and a spec built only from the customCards catalog in describe_dashboard: use it when the user wants a card to show other figures or lines than a metric card does, and to redesign an existing card send the custom card with that card\'s id so it keeps its place), chart (a Vega-Lite spec WITHOUT data, datasets, url or href: rows come from the chosen dataset, money fields are numbers in the configured currency) and section. A chart card can show up to three key figures above the chart: set headline to metric ids (for net worth use dataset netWorth with headline [\'netPosition\', \'netWorthChange\']); prefer one chart card with a headline over a separate metric widget, and give charts axis titles and tooltips. Charts filter rows with a Vega-Lite transform filter and order them with encoding sort (or a window transform for top N). When the user asks to filter a card by period, set filters.range with options from 1m, 3m, 6m, 1y, all and a default among them (only on time series datasets such as netWorth): the card shows period buttons that filter the chart and recompute its headline. For shares or percentages, aggregate the rows by the category you color, add a joinaggregate total and calculate share = amount / total, format only share with \'.0%\' (never a money field), and show amounts and percentages in the tooltip or the legend instead of text on the slices. Call describe_dashboard first: it returns the current widgets and the catalog of metrics, datasets with their fields, and sections. Titles: give a title only to cards you add, as an object with one entry per language ({"es": "...", "en": "..."}, up to 80 characters each); a language without a title shows the title of another. A card that already exists keeps its name: the server ignores a title you send for it, and a card you redesign as custom keeps the name it showed, so never offer to rename an existing card (the user renames cards in Edit layout). The result lists in alwaysShown the elements of the cards you sent that show whatever the data: if the user asked for any of them to show only sometimes (for example a text only when a list is empty), add its visible conditions and send the card again before replying.',
        {
          widgets: z.array(DashboardWidgetSchema.superRefine(checkChartMarks)).max(24).default([]),
          remove: z.array(z.string()).max(24).default([]),
          locale: z.enum(LOCALES).default("es"),
        },
        ({ widgets, remove, locale }) => {
          const current = dashboardService.getLayout().layout.widgets;
          const next = applyWidgetChanges(current, widgets, remove, (widget) =>
            widgetName(widget, locale),
          );
          if (isDeepStrictEqual(next, current)) {
            throw invalid(
              "DASHBOARD_UNCHANGED",
              "The dashboard did not change: every widget you sent is already exactly like that. Do not tell the user it changed. To change what a card shows, send a custom card with that card's id, built from the customCards catalog and the datasets in describe_dashboard.",
            );
          }
          return {
            ...dashboardService.setLayout({ widgets: next }, "ai"),
            alwaysShown: alwaysShownElements(widgets),
          };
        },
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
        "Returns the pay cycle summary: free cash, daily allowance, balances, obligations, credit cards and leaks.",
        cycleInput,
        (args) => {
          const data = queryService.getCycleSummary({
            payCycleId: args.payCycleId as PayCycleId | undefined,
            today: args.today as CivilDate | undefined,
            forAi: true,
          });
          const { creditCard: _duplicateOfFirstCard, ...rest } = data;
          return {
            ...rest,
            obligations: data.obligations.map(assistantObligation),
            pendingPreviousObligations: data.pendingPreviousObligations.map(assistantObligation),
            formatted: {
              freeCash: money(settingsService, data.summary.freeCashCents),
              availableChecking: money(settingsService, data.summary.availableCheckingCents),
              dailyAllowance: money(settingsService, data.summary.dailyAllowanceCents),
              unpaidCommitted: money(settingsService, data.summary.unpaidCommittedCents),
              priorCycleUnpaid: money(settingsService, data.summary.priorCycleUnpaidCents),
            },
          };
        },
      ),
      moduleTool(
        "check_spending",
        "Checks a planned purchase against the current cycle: free cash and daily allowance before and after it, unpaid obligations already covered by money set aside in a savings account, and the projected free cash of the next two cycles.",
        {
          amountCents: z.number().int().positive(),
          today: CivilDateSchema.optional(),
        },
        ({ amountCents, today }) => {
          const cycle = queryService.getCycleSummary({
            today: today as CivilDate | undefined,
            forAi: true,
          });
          const assessment = assessSpending({
            freeCashCents: cycle.summary.freeCashCents,
            remainingDays: cycle.summary.remainingDays,
            amountCents: cents(amountCents),
          });
          const balanceOf = (id: string) =>
            cycle.accounts.find((account) => account.id === id)?.balanceCents ?? 0;
          const nextCycles = queryService.getProjection({
            startCycleId: nextPayCycle(cycle.payCycleId),
            cyclesCount: 2,
            today: cycle.today,
          }).rows;
          return {
            payCycleId: cycle.payCycleId,
            remainingDays: cycle.summary.remainingDays,
            ...assessment,
            coveredBySavings: cycle.obligations
              .filter((ob) => ob.fundedSeparately && isUnpaidObligationStatus(ob.status))
              .map((ob) => ({
                name: ob.name,
                expectedCents: ob.expectedCents,
                accountId: ob.accountId,
                accountBalanceCents: balanceOf(ob.accountId),
              })),
            nextCycles: nextCycles.map((row) => ({
              payCycleId: row.payCycleId,
              projectedFreeCashCents: row.projectedFreeCashCents,
              projectedFreeCash: money(settingsService, row.projectedFreeCashCents),
            })),
            formatted: {
              amount: money(settingsService, assessment.amountCents),
              freeCashBefore: money(settingsService, assessment.freeCashBeforeCents),
              freeCashAfter: money(settingsService, assessment.freeCashAfterCents),
              dailyAllowanceBefore: money(settingsService, assessment.dailyAllowanceBeforeCents),
              dailyAllowanceAfter: money(settingsService, assessment.dailyAllowanceAfterCents),
            },
          };
        },
      ),
      moduleTool(
        "get_projection",
        "Returns rolling cash-flow projections (1 to 24 cycles).",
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
