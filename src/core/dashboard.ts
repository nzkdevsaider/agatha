import { z } from "zod";
import { type CivilDate, addDays, daysBetweenInclusive } from "./calendar";
import { type ObligationStatus, isUnpaidObligationStatus } from "./cycles";
import { LOCALES, type Locale } from "./locales";
import { DATASET_IDS, type DatasetId, METRIC_IDS, type MetricId } from "./metric-ids";
import { type ComparisonOp, datasetsInSpec, findWidgetSpecIssues } from "./widget-catalog";

export { DATASET_IDS, type DatasetId, METRIC_IDS, type MetricId };

interface ObligationFact {
  name: string;
  category: string;
  status: string;
  expectedCents: number;
  actualCents: number | null;
  dueDate: string;
  maxGraceDays?: number;
  fundedSeparately?: boolean;
}

export interface DashboardFacts {
  today?: string;
  summary: {
    freeCashCents: number;
    quarantinedCents: number;
    unpaidCommittedCents: number;
    priorCycleUnpaidCents: number;
    totalCommittedCents: number;
    remainingDays: number;
    dailyAllowanceCents: number;
  };
  accounts: Array<{
    id: string;
    name: string;
    type: string;
    balanceCents: number;
    creditLimitCents?: number | null;
  }>;
  obligations: ObligationFact[];
  pendingPreviousObligations?: Array<ObligationFact & { payCycleId: string }>;
  creditCards: Array<{ name: string; debtCents: number }>;
  leaks: Array<{ code: string; amountCents: number }>;
  forecast: Array<{
    payCycleId: string;
    expectedIncomeCents: number;
    expectedCommittedCents: number;
    projectedFreeCashCents: number;
  }>;
  netWorthHistory: Array<{ payCycleId: string; netWorthCents: number }>;
  spendingByCategory?: Array<{ category: string; amountCents: number }>;
}

export type FormulaUnit = "usd" | "days";

export type FormulaExpr =
  | { kind: "term"; id: string }
  | { kind: "sum"; id: string }
  | { kind: "op"; op: "+" | "−" | "÷"; args: FormulaExpr[] }
  | { kind: "round"; arg: FormulaExpr };

export interface FormulaItem {
  label: string;
  value: number;
}

export interface FormulaTerm {
  id: string;
  symbol: string;
  unit: FormulaUnit;
  description: string;
  sources: string[];
  value: number;
  items?: FormulaItem[];
}

export interface MetricEvaluation {
  id: MetricId;
  symbol: string;
  unit: FormulaUnit;
  description: string;
  value: number;
  verified: boolean;
  expr: FormulaExpr;
  terms: FormulaTerm[];
  text: string;
}

interface TermDefinition {
  id: string;
  symbol: string;
  unit: FormulaUnit;
  description: string;
  sources: string[];
  compute: (facts: DashboardFacts) => number | FormulaItem[];
}

interface MetricDefinition {
  symbol: string;
  unit: FormulaUnit;
  description: string;
  reported: (facts: DashboardFacts) => number;
  terms: TermDefinition[];
  expr: FormulaExpr;
}

const MAIN_CHECKING_ID = "acc-checking";

const term = (id: string): FormulaExpr => ({ kind: "term", id });
const sum = (id: string): FormulaExpr => ({ kind: "sum", id });

const TERMS = {
  checking: {
    id: "checking",
    symbol: "C",
    unit: "usd",
    description: "Ledger balance of the main checking account (acc-checking)",
    sources: ["accounts.opening_balance_cents", "transactions.amount_cents (acc-checking)"],
    compute: (facts) =>
      facts.accounts.find((account) => account.id === MAIN_CHECKING_ID)?.balanceCents ?? 0,
  },
  reserve: {
    id: "reserve",
    symbol: "Q",
    unit: "usd",
    description: "Carryover reserve held back until its release date (0 without an active rule)",
    sources: ["carryover_rules", "transactions.amount_cents (Income of this cycle)"],
    compute: (facts) => facts.summary.quarantinedCents,
  },
  unpaid: {
    id: "unpaid",
    symbol: "U",
    unit: "usd",
    description:
      "Expected amount of this cycle's unpaid obligations paid from the main account (obligations paid from a savings account are left out)",
    sources: ["cycle_obligations.status", "recurring_templates.expected_cents"],
    compute: (facts) =>
      facts.obligations
        .filter(
          (obligation) =>
            isUnpaidObligationStatus(obligation.status as ObligationStatus) &&
            !obligation.fundedSeparately,
        )
        .map((obligation) => ({ label: obligation.name, value: obligation.expectedCents })),
  },
  priorUnpaid: {
    id: "priorUnpaid",
    symbol: "P",
    unit: "usd",
    description: "Obligations from earlier cycles that are still unpaid",
    sources: ["cycle_obligations (earlier cycles)", "recurring_templates.expected_cents"],
    compute: (facts) => facts.summary.priorCycleUnpaidCents,
  },
  freeCash: {
    id: "freeCash",
    symbol: "L",
    unit: "usd",
    description: "Free cash of this cycle",
    sources: ["dashboard metric freeCash"],
    compute: (facts) => facts.summary.freeCashCents,
  },
  remainingDays: {
    id: "remainingDays",
    symbol: "N",
    unit: "days",
    description: "Days left in the current Q15/Q30 pay cycle, today included",
    sources: ["calendar (America/Panama pay cycle window)"],
    compute: (facts) => facts.summary.remainingDays,
  },
  obligationAmounts: {
    id: "obligationAmounts",
    symbol: "o",
    unit: "usd",
    description: "Each obligation of this cycle: the paid amount when paid, otherwise the expected",
    sources: ["cycle_obligations.actual_cents", "recurring_templates.expected_cents"],
    compute: (facts) =>
      facts.obligations.map((obligation) => ({
        label: obligation.name,
        value: obligation.actualCents ?? obligation.expectedCents,
      })),
  },
  cashBalances: {
    id: "cashBalances",
    symbol: "b",
    unit: "usd",
    description: "Balance of each checking and savings account",
    sources: ["accounts.opening_balance_cents", "transactions.amount_cents"],
    compute: (facts) =>
      facts.accounts
        .filter((account) => account.type === "Checking" || account.type === "Savings")
        .map((account) => ({ label: account.name, value: account.balanceCents })),
  },
  cardDebts: {
    id: "cardDebts",
    symbol: "k",
    unit: "usd",
    description: "Projected debt of each credit card",
    sources: ["accounts (CreditCard)", "transactions.amount_cents"],
    compute: (facts) =>
      facts.creditCards.map((card) => ({ label: card.name, value: card.debtCents })),
  },
  leakAmounts: {
    id: "leakAmounts",
    symbol: "f",
    unit: "usd",
    description: "Amount of each detected money leak",
    sources: ["cycle_obligations", "statement_snapshots.delta_cents"],
    compute: (facts) => facts.leaks.map((leak) => ({ label: leak.code, value: leak.amountCents })),
  },
  netWorthNow: {
    id: "netWorthNow",
    symbol: "N",
    unit: "usd",
    description:
      "Net worth at the close of this pay cycle: checking and savings minus credit card debt",
    sources: ["accounts.opening_balance_cents", "transactions.amount_cents (up to this cycle)"],
    compute: (facts) => facts.netWorthHistory.at(-1)?.netWorthCents ?? 0,
  },
  netWorthPrevious: {
    id: "netWorthPrevious",
    symbol: "M",
    unit: "usd",
    description: "Net worth at the close of the first pay cycle of the period shown",
    sources: [
      "accounts.opening_balance_cents",
      "transactions.amount_cents (up to the first cycle of the period)",
    ],
    compute: (facts) => facts.netWorthHistory[0]?.netWorthCents ?? 0,
  },
} satisfies Record<string, TermDefinition>;

const sumOf = (items: FormulaItem[]) => items.reduce((total, item) => total + item.value, 0);

const METRICS: Record<MetricId, MetricDefinition> = {
  freeCash: {
    symbol: "L",
    unit: "usd",
    description:
      "Money you can still spend this cycle: main checking balance minus the carryover reserve, this cycle's unpaid obligations and earlier unpaid obligations",
    reported: (facts) => facts.summary.freeCashCents,
    terms: [TERMS.checking, TERMS.reserve, TERMS.unpaid, TERMS.priorUnpaid],
    expr: {
      kind: "op",
      op: "−",
      args: [term("checking"), term("reserve"), term("unpaid"), term("priorUnpaid")],
    },
  },
  dailyAllowance: {
    symbol: "D",
    unit: "usd",
    description: "Free cash spread evenly over the days left in the cycle",
    reported: (facts) => facts.summary.dailyAllowanceCents,
    terms: [TERMS.freeCash, TERMS.remainingDays],
    expr: {
      kind: "round",
      arg: { kind: "op", op: "÷", args: [term("freeCash"), term("remainingDays")] },
    },
  },
  remainingDays: {
    symbol: "R",
    unit: "days",
    description: "Days left in the current pay cycle until the next one starts, today included",
    reported: (facts) => facts.summary.remainingDays,
    terms: [TERMS.remainingDays],
    expr: term("remainingDays"),
  },
  committed: {
    symbol: "T",
    unit: "usd",
    description: "Total committed to this cycle's obligations",
    reported: (facts) => facts.summary.totalCommittedCents,
    terms: [TERMS.obligationAmounts],
    expr: sum("obligationAmounts"),
  },
  unpaidCommitted: {
    symbol: "U",
    unit: "usd",
    description: "Still to pay in this cycle's obligations",
    reported: (facts) => facts.summary.unpaidCommittedCents,
    terms: [TERMS.unpaid],
    expr: sum("unpaid"),
  },
  cash: {
    symbol: "B",
    unit: "usd",
    description: "Money in checking and savings accounts",
    reported: (facts) => sumOf(TERMS.cashBalances.compute(facts)),
    terms: [TERMS.cashBalances],
    expr: sum("cashBalances"),
  },
  cardDebt: {
    symbol: "K",
    unit: "usd",
    description: "Projected debt across credit cards",
    reported: (facts) => sumOf(TERMS.cardDebts.compute(facts)),
    terms: [TERMS.cardDebts],
    expr: sum("cardDebts"),
  },
  netPosition: {
    symbol: "W",
    unit: "usd",
    description: "Cash in checking and savings minus credit card debt",
    reported: (facts) =>
      sumOf(TERMS.cashBalances.compute(facts)) - sumOf(TERMS.cardDebts.compute(facts)),
    terms: [
      {
        ...TERMS.cashBalances,
        symbol: "B",
        compute: (facts) => sumOf(TERMS.cashBalances.compute(facts)),
      },
      {
        ...TERMS.cardDebts,
        symbol: "K",
        compute: (facts) => sumOf(TERMS.cardDebts.compute(facts)),
      },
    ],
    expr: { kind: "op", op: "−", args: [term("cashBalances"), term("cardDebts")] },
  },
  leaks: {
    symbol: "F",
    unit: "usd",
    description: "Total of detected money leaks this cycle",
    reported: (facts) => sumOf(TERMS.leakAmounts.compute(facts)),
    terms: [TERMS.leakAmounts],
    expr: sum("leakAmounts"),
  },
  netWorthChange: {
    symbol: "V",
    unit: "usd",
    description:
      "Change in net worth over the period shown: last cycle close minus the first one (the whole history unless the card filters a range)",
    reported: (facts) => TERMS.netWorthNow.compute(facts) - TERMS.netWorthPrevious.compute(facts),
    terms: [TERMS.netWorthNow, TERMS.netWorthPrevious],
    expr: { kind: "op", op: "−", args: [term("netWorthNow"), term("netWorthPrevious")] },
  },
};

function resolveTerm(definition: TermDefinition, facts: DashboardFacts): FormulaTerm {
  const computed = definition.compute(facts);
  const { compute: _compute, ...rest } = definition;
  return Array.isArray(computed)
    ? { ...rest, value: sumOf(computed), items: computed }
    : { ...rest, value: computed };
}

const findTerm = (terms: FormulaTerm[], id: string) => {
  const found = terms.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`Unknown formula term: ${id}`);
  return found;
};

export function evaluateFormula(expr: FormulaExpr, terms: FormulaTerm[]): number {
  switch (expr.kind) {
    case "term":
    case "sum":
      return findTerm(terms, expr.id).value;
    case "round":
      return Math.round(evaluateFormula(expr.arg, terms));
    case "op": {
      const [first = 0, ...rest] = expr.args.map((arg) => evaluateFormula(arg, terms));
      if (expr.op === "÷") return rest[0] ? first / rest[0] : 0;
      return rest.reduce(
        (total, value) => (expr.op === "+" ? total + value : total - value),
        first,
      );
    }
  }
}

export function formatFormulaValue(value: number, unit: FormulaUnit): string {
  const text = unit === "usd" ? (Math.abs(value) / 100).toFixed(2) : String(Math.abs(value));
  return value < 0 ? `−${text}` : text;
}

function renderSymbols(expr: FormulaExpr, terms: FormulaTerm[]): string {
  switch (expr.kind) {
    case "term":
      return findTerm(terms, expr.id).symbol;
    case "sum":
      return `Σ ${findTerm(terms, expr.id).symbol}ᵢ`;
    case "round":
      return `round(${renderSymbols(expr.arg, terms)})`;
    case "op":
      return expr.args
        .map((arg) =>
          arg.kind === "op" ? `(${renderSymbols(arg, terms)})` : renderSymbols(arg, terms),
        )
        .join(` ${expr.op} `);
  }
}

function renderValues(expr: FormulaExpr, terms: FormulaTerm[]): string {
  switch (expr.kind) {
    case "term": {
      const found = findTerm(terms, expr.id);
      return formatFormulaValue(found.value, found.unit);
    }
    case "sum": {
      const found = findTerm(terms, expr.id);
      const items = found.items ?? [];
      return items.length === 0
        ? formatFormulaValue(0, found.unit)
        : items.map((item) => formatFormulaValue(item.value, found.unit)).join(" + ");
    }
    case "round":
      return `round(${renderValues(expr.arg, terms)})`;
    case "op":
      return expr.args
        .map((arg) =>
          arg.kind === "op" ? `(${renderValues(arg, terms)})` : renderValues(arg, terms),
        )
        .join(` ${expr.op} `);
  }
}

export function evaluateMetric(id: MetricId, facts: DashboardFacts): MetricEvaluation {
  const definition = METRICS[id];
  const terms = definition.terms.map((candidate) => resolveTerm(candidate, facts));
  const value = definition.reported(facts);
  const verified = evaluateFormula(definition.expr, terms) === value;
  const text = [
    definition.symbol,
    renderSymbols(definition.expr, terms),
    renderValues(definition.expr, terms),
    formatFormulaValue(value, definition.unit),
  ].join(" = ");
  return {
    id,
    symbol: definition.symbol,
    unit: definition.unit,
    description: definition.description,
    value,
    verified,
    expr: definition.expr,
    terms,
    text,
  };
}

export interface DatasetField {
  name: string;
  description: string;
  formula?: string;
}

export type DatasetRow = Record<string, string | number | null>;

export interface DatasetEvaluation {
  id: DatasetId;
  description: string;
  sources: string[];
  fields: DatasetField[];
  rows: DatasetRow[];
  verified: boolean;
}

interface DatasetDefinition {
  description: string;
  sources: string[];
  fields: DatasetField[];
  rows: (facts: DashboardFacts) => DatasetRow[];
  verify?: (facts: DashboardFacts) => boolean;
}

const dollars = (valueCents: number) => valueCents / 100;
const dollarsOrNull = (valueCents: number | null | undefined) =>
  valueCents === null || valueCents === undefined ? null : dollars(valueCents);

function daysUntilOverdue(obligation: ObligationFact, today: string | undefined): number | null {
  if (!today) return null;
  const firstOverdueDay = addDays(
    obligation.dueDate as CivilDate,
    (obligation.maxGraceDays ?? 0) + 1,
  );
  return Math.max(0, daysBetweenInclusive(today as CivilDate, firstOverdueDay) - 1);
}

function unpaidObligationRow(obligation: ObligationFact, today: string | undefined) {
  return {
    name: obligation.name,
    dueDate: obligation.dueDate,
    amount: dollars(obligation.expectedCents),
    status: obligation.status,
    daysUntilOverdue: daysUntilOverdue(obligation, today),
  };
}

const isUnpaid = (obligation: ObligationFact) =>
  isUnpaidObligationStatus(obligation.status as ObligationStatus);

const UNPAID_OBLIGATION_FIELDS: DatasetField[] = [
  { name: "name", description: "Obligation name" },
  { name: "dueDate", description: "Due date (YYYY-MM-DD)" },
  { name: "amount", description: "Expected amount (USD)" },
  { name: "status", description: "Upcoming, Due, GracePeriod or Overdue" },
  {
    name: "daysUntilOverdue",
    description: "Days left before the obligation is marked Overdue, 0 once it is",
    formula: "daysUntilOverdue = max(0, dueDate + grace days + 1 − today)",
  },
];

function availableCents(account: DashboardFacts["accounts"][number]): number | null {
  if (account.type !== "CreditCard") return account.balanceCents;
  if (account.creditLimitCents === null || account.creditLimitCents === undefined) return null;
  return account.creditLimitCents - Math.max(0, -account.balanceCents);
}

const DATASETS: Record<DatasetId, DatasetDefinition> = {
  forecast: {
    description: "Rolling forecast of the next six pay cycles",
    sources: [
      "recurring_templates.expected_cents",
      "data/seed.config.json expectedBiweeklyNetCents",
    ],
    fields: [
      { name: "cycle", description: "Pay cycle id (YYYY-MM-Q15 or YYYY-MM-Q30)" },
      { name: "income", description: "Expected net income of the cycle (USD)" },
      {
        name: "committed",
        description:
          "Sum of the expected amounts of the cycle's obligations paid from the main account (USD); obligations paid from a savings account are left out",
      },
      {
        name: "projectedFree",
        description: "Projected free cash of the cycle (USD)",
        formula: "projectedFree = income − committed",
      },
    ],
    rows: (facts) =>
      facts.forecast.map((row) => ({
        cycle: row.payCycleId,
        income: dollars(row.expectedIncomeCents),
        committed: dollars(row.expectedCommittedCents),
        projectedFree: dollars(row.projectedFreeCashCents),
      })),
    verify: (facts) =>
      facts.forecast.every(
        (row) =>
          row.expectedIncomeCents - row.expectedCommittedCents === row.projectedFreeCashCents,
      ),
  },
  obligations: {
    description: "Obligations of the current pay cycle",
    sources: ["cycle_obligations", "recurring_templates"],
    fields: [
      { name: "name", description: "Obligation name" },
      { name: "category", description: "Category" },
      {
        name: "status",
        description: "Upcoming, Due, GracePeriod, Overdue, PaidUnverified or PaidWithProof",
      },
      { name: "dueDate", description: "Due date (YYYY-MM-DD)" },
      { name: "expected", description: "Expected amount (USD)" },
      { name: "actual", description: "Paid amount (USD), null while unpaid" },
      {
        name: "amount",
        description: "Amount that counts for the cycle (USD)",
        formula: "amount = actual ?? expected",
      },
    ],
    rows: (facts) =>
      facts.obligations.map((obligation) => ({
        name: obligation.name,
        category: obligation.category,
        status: obligation.status,
        dueDate: obligation.dueDate,
        expected: dollars(obligation.expectedCents),
        actual: obligation.actualCents === null ? null : dollars(obligation.actualCents),
        amount: dollars(obligation.actualCents ?? obligation.expectedCents),
      })),
  },
  accounts: {
    description: "Accounts and cards with their ledger balance",
    sources: ["accounts", "transactions.amount_cents"],
    fields: [
      { name: "name", description: "Account name" },
      { name: "type", description: "Checking, Savings or CreditCard" },
      {
        name: "balance",
        description: "Ledger balance (USD)",
        formula: "balance = opening balance + Σ movements of the account",
      },
      { name: "limit", description: "Credit limit of a credit card (USD), null otherwise" },
      {
        name: "available",
        description:
          "What the user can spend (USD): for a credit card the limit minus its debt (null when it has no limit), the balance otherwise",
        formula: "available = limit − debt (credit card); available = balance (other accounts)",
      },
    ],
    rows: (facts) =>
      facts.accounts.map((account) => ({
        name: account.name,
        type: account.type,
        balance: dollars(account.balanceCents),
        limit: account.type === "CreditCard" ? dollarsOrNull(account.creditLimitCents) : null,
        available: dollarsOrNull(availableCents(account)),
      })),
  },
  cards: {
    description: "Projected debt of each credit card",
    sources: ["accounts (CreditCard)", "transactions.amount_cents"],
    fields: [
      { name: "name", description: "Card name" },
      {
        name: "debt",
        description: "Projected debt (USD)",
        formula: "debt = max(0, −card balance)",
      },
    ],
    rows: (facts) =>
      facts.creditCards.map((card) => ({ name: card.name, debt: dollars(card.debtCents) })),
  },
  spendingByCategory: {
    description:
      "Real expenses of the current pay cycle summed by category, largest first (transfers and income left out)",
    sources: ["transactions.category", "transactions.amount_cents"],
    fields: [
      { name: "category", description: "Category name" },
      { name: "amount", description: "Spent in the cycle (USD)" },
    ],
    rows: (facts) =>
      (facts.spendingByCategory ?? []).map((row) => ({
        category: row.category,
        amount: dollars(row.amountCents),
      })),
  },
  unpaidObligations: {
    description:
      "Obligations of the current pay cycle that are not paid yet, with the days left before they turn overdue",
    sources: ["cycle_obligations", "recurring_templates.max_grace_days"],
    fields: UNPAID_OBLIGATION_FIELDS,
    rows: (facts) =>
      facts.obligations.filter(isUnpaid).map((ob) => unpaidObligationRow(ob, facts.today)),
  },
  previousUnpaidObligations: {
    description:
      "Obligations of earlier pay cycles still unpaid, oldest due date first, each with the cycle it belongs to",
    sources: ["cycle_obligations", "recurring_templates.max_grace_days"],
    fields: [
      UNPAID_OBLIGATION_FIELDS[0] as DatasetField,
      { name: "cycle", description: "Pay cycle id it belongs to (YYYY-MM-Q15 or YYYY-MM-Q30)" },
      ...UNPAID_OBLIGATION_FIELDS.slice(1),
    ],
    rows: (facts) =>
      (facts.pendingPreviousObligations ?? []).map((ob) => {
        const { name, ...rest } = unpaidObligationRow(ob, facts.today);
        return { name, cycle: ob.payCycleId, ...rest };
      }),
  },
  leaks: {
    description: "Money leaks detected in the current cycle",
    sources: ["cycle_obligations", "statement_snapshots.delta_cents"],
    fields: [
      {
        name: "kind",
        description: "FREE_CASH_OVERSPENT, STATEMENT_VARIANCE, BILL_CREEP or MISSING_RECEIPT",
      },
      { name: "amount", description: "Leak amount (USD)" },
    ],
    rows: (facts) =>
      facts.leaks.map((leak) => ({ kind: leak.code, amount: dollars(leak.amountCents) })),
  },
  netWorth: {
    description:
      "Net worth (checking and savings minus credit card debt) at the close of every pay cycle since the first movement (up to 48 cycles), oldest first. Supports range filters",
    sources: [
      "accounts.opening_balance_cents",
      "transactions.amount_cents",
      "transactions.pay_cycle_id",
    ],
    fields: [
      { name: "cycle", description: "Pay cycle id (YYYY-MM-Q15 or YYYY-MM-Q30)" },
      { name: "netWorth", description: "Net worth at the close of the cycle (USD)" },
      {
        name: "change",
        description: "Change against the previous cycle (USD, null for the first row)",
        formula: "change = netWorth − previous netWorth",
      },
    ],
    rows: (facts) =>
      facts.netWorthHistory.map((row, index) => {
        const previous = facts.netWorthHistory[index - 1];
        return {
          cycle: row.payCycleId,
          netWorth: dollars(row.netWorthCents),
          change: previous ? dollars(row.netWorthCents - previous.netWorthCents) : null,
        };
      }),
  },
};

export function describeDatasetCatalog(): string {
  return DATASET_IDS.map((id) => {
    const definition = DATASETS[id];
    const fields = definition.fields
      .map((field) => `${field.name}${field.formula ? ` (${field.formula})` : ""}`)
      .join(", ");
    return `${id}: ${definition.description}; fields: ${fields}`;
  }).join("\n");
}

export function describeMetricCatalog(): string {
  return METRIC_IDS.map((id) => `${id}: ${METRICS[id].description}`).join("\n");
}

export function evaluateDataset(id: DatasetId, facts: DashboardFacts): DatasetEvaluation {
  const definition = DATASETS[id];
  return {
    id,
    description: definition.description,
    sources: definition.sources,
    fields: definition.fields,
    rows: definition.rows(facts),
    verified: definition.verify ? definition.verify(facts) : true,
  };
}

const FORBIDDEN_SPEC_KEYS = new Set(["data", "datasets", "url", "href"]);
const SPEC_ROOT_KEYS = ["mark", "layer", "concat", "hconcat", "vconcat", "facet", "repeat"];
const MAX_SPEC_LENGTH = 20_000;

function findForbiddenKey(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findForbiddenKey(item);
      if (found) return found;
    }
    return null;
  }
  if (value === null || typeof value !== "object") return null;
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_SPEC_KEYS.has(key)) return key;
    const found = findForbiddenKey(child);
    if (found) return found;
  }
  return null;
}

const VEGA_LITE_MARKS = new Set([
  "arc",
  "area",
  "bar",
  "boxplot",
  "circle",
  "errorband",
  "errorbar",
  "geoshape",
  "image",
  "line",
  "point",
  "rect",
  "rule",
  "square",
  "text",
  "tick",
  "trail",
]);

function findUnknownMarks(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(findUnknownMarks);
  if (!node || typeof node !== "object") return [];
  return Object.entries(node).flatMap(([key, value]) => {
    if (key !== "mark") return findUnknownMarks(value);
    const type = typeof value === "string" ? value : (value as { type?: unknown } | null)?.type;
    return typeof type === "string" && !VEGA_LITE_MARKS.has(type) ? [type] : [];
  });
}

export function checkChartMarks(widget: DashboardWidget, ctx: z.RefinementCtx) {
  if (widget.kind !== "chart") return;
  for (const mark of findUnknownMarks(widget.spec)) {
    ctx.addIssue({
      code: "custom",
      path: ["spec"],
      message: `"${mark}" is not a Vega-Lite mark (use one of: ${[...VEGA_LITE_MARKS].join(", ")}). To show rows as a table, send a custom card with a Table element instead of a chart`,
    });
  }
}

export const VegaLiteSpecSchema = z.record(z.string(), z.unknown()).superRefine((spec, ctx) => {
  if (!SPEC_ROOT_KEYS.some((key) => key in spec)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Spec needs one of: ${SPEC_ROOT_KEYS.join(", ")}`,
    });
  }
  const forbidden = findForbiddenKey(spec);
  if (forbidden) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `"${forbidden}" is not allowed: the chart receives its rows from the selected dataset`,
    });
  }
  if (JSON.stringify(spec).length > MAX_SPEC_LENGTH) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Spec is too large" });
  }
});

const WidgetIdSchema = z
  .string()
  .regex(/^[a-z0-9-]{1,40}$/, "Use 1-40 lowercase letters, digits or dashes");
const SpanSchema = z.number().int().min(1).max(12).optional();
const RowsSchema = z.number().int().min(1).max(6).optional();
const GridXSchema = z.number().int().min(0).max(11).optional();
const GridYSchema = z.number().int().min(0).max(99).optional();

export const SECTION_IDS = ["balances", "leaks", "forecast"] as const;

export const SECTION_CONTENT: Record<
  (typeof SECTION_IDS)[number],
  { description: string; metrics: MetricId[]; datasets: DatasetId[] }
> = {
  balances: {
    description:
      "Balances list: main checking, savings, the carryover reserve while a rule applies, and each credit card debt",
    metrics: ["cash", "cardDebt"],
    datasets: ["accounts", "cards"],
  },
  leaks: {
    description: "Money leaks detected in this cycle, grouped by kind",
    metrics: ["leaks"],
    datasets: ["leaks"],
  },
  forecast: {
    description: "Table of the rolling forecast for the next six pay cycles",
    metrics: [],
    datasets: ["forecast"],
  },
};

export const RANGE_IDS = ["1m", "3m", "6m", "1y", "all"] as const;

export type RangeId = (typeof RANGE_IDS)[number];

const RANGE_CYCLES: Record<Exclude<RangeId, "all">, number> = {
  "1m": 2,
  "3m": 6,
  "6m": 12,
  "1y": 24,
};

export const TIME_SERIES_DATASETS: ReadonlySet<DatasetId> = new Set(["netWorth"]);

export function applyRange(facts: DashboardFacts, range: RangeId): DashboardFacts {
  if (range === "all") return facts;
  return { ...facts, netWorthHistory: facts.netWorthHistory.slice(-RANGE_CYCLES[range]) };
}

const ChartFiltersSchema = z.object({
  range: z
    .object({
      options: z.array(z.enum(RANGE_IDS)).min(2).max(RANGE_IDS.length),
      default: z.enum(RANGE_IDS),
    })
    .refine((range) => range.options.includes(range.default), {
      message: "The default range must be one of the options",
    }),
});

function findTableFieldIssues(spec: Record<string, unknown>) {
  const elements = spec.elements as Record<
    string,
    { type: string; props: Record<string, unknown> }
  >;
  return Object.entries(elements).flatMap(([key, element]) => {
    if (element.type !== "Table") return [];
    const dataset = element.props.dataset as DatasetId;
    const known = new Set(DATASETS[dataset].fields.map((field) => field.name));
    const props = element.props as {
      columns: Array<{ field: string }>;
      filter?: Array<{ field: string }> | null;
      sort?: { field: string } | null;
    };
    const used: Array<{ field: string; path: PropertyKey[] }> = [
      ...props.columns.map(({ field }, index) => ({ field, path: ["columns", index, "field"] })),
      ...(props.filter ?? []).map(({ field }, index) => ({
        field,
        path: ["filter", index, "field"],
      })),
      ...(props.sort ? [{ field: props.sort.field, path: ["sort", "field"] }] : []),
    ];
    return used.flatMap(({ field, path }) =>
      known.has(field)
        ? []
        : [
            {
              path: ["elements", key, "props", ...path],
              message: `Field "${field}" is not in dataset "${dataset}" (fields: ${[...known].join(", ")})`,
            },
          ],
    );
  });
}

type CellValue = DatasetRow[string];

export interface RowSelection {
  filter?: Array<{ field: string; op: ComparisonOp; value: CellValue }> | null;
  sort?: { field: string; direction: "asc" | "desc" } | null;
  limit?: number | null;
}

function compareCells(a: CellValue, b: CellValue): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

function matches(cell: CellValue, op: ComparisonOp, value: CellValue): boolean {
  if (op === "eq") return cell === value;
  if (op === "neq") return cell !== value;
  if (cell === null || value === null) return false;
  const order = compareCells(cell, value);
  if (op === "gt") return order > 0;
  if (op === "gte") return order >= 0;
  if (op === "lt") return order < 0;
  return order <= 0;
}

export function pendingObligationsCents(
  summary: Pick<DashboardFacts["summary"], "unpaidCommittedCents" | "priorCycleUnpaidCents">,
): number | null {
  const pending = summary.unpaidCommittedCents + summary.priorCycleUnpaidCents;
  return pending > 0 ? pending : null;
}

export function selectRows<Row extends DatasetRow>(
  rows: readonly Row[],
  selection: RowSelection,
): Row[] {
  const kept = rows.filter((row) =>
    (selection.filter ?? []).every(({ field, op, value }) =>
      matches(row[field] ?? null, op, value),
    ),
  );
  const { sort } = selection;
  if (sort) {
    const sign = sort.direction === "asc" ? 1 : -1;
    kept.sort((a, b) => sign * compareCells(a[sort.field] ?? null, b[sort.field] ?? null));
  }
  return selection.limit ? kept.slice(0, selection.limit) : kept;
}

function withChildren(spec: unknown): unknown {
  if (typeof spec !== "object" || spec === null) return spec;
  const { elements } = spec as { elements?: unknown };
  if (typeof elements !== "object" || elements === null || Array.isArray(elements)) return spec;
  return {
    ...spec,
    elements: Object.fromEntries(
      Object.entries(elements).map(([key, element]) => [
        key,
        typeof element === "object" && element !== null && !("children" in element)
          ? { ...element, children: [] }
          : element,
      ]),
    ),
  };
}

const CustomWidgetSpecSchema = z.preprocess(
  withChildren,
  z.record(z.string(), z.unknown()).superRefine((spec, ctx) => {
    const issues = findWidgetSpecIssues(spec);
    for (const issue of issues.length > 0 ? issues : findTableFieldIssues(spec)) {
      ctx.addIssue({ code: "custom", message: issue.message, path: issue.path });
    }
  }),
);

export function alwaysShownElements(widgets: readonly DashboardWidget[]) {
  return widgets.flatMap((widget) => {
    if (widget.kind !== "custom") return [];
    const { root, elements } = widget.spec as {
      root: string;
      elements: Record<string, { type: string; props: Record<string, unknown>; visible?: unknown }>;
    };
    return Object.entries(elements).flatMap(([key, element]) => {
      if (key === root || element.type === "Stack" || element.visible) return [];
      const text = element.props.content ?? element.props.text;
      return [
        {
          widget: widget.id,
          element: key,
          type: element.type,
          ...(typeof text === "string" ? { content: text } : {}),
        },
      ];
    });
  });
}

export const WIDGET_TITLE_MAX_LENGTH = 80;

const TitleTextSchema = z.string().trim().min(1).max(WIDGET_TITLE_MAX_LENGTH);

const WidgetTitleSchema = z.union([
  TitleTextSchema,
  z
    .partialRecord(z.enum(LOCALES), TitleTextSchema)
    .refine((titles) => Object.keys(titles).length > 0, "Give the title in at least one language"),
]);

export type WidgetTitle = z.infer<typeof WidgetTitleSchema>;

export function titleIn(title: WidgetTitle | undefined, locale: Locale): string | undefined {
  if (title === undefined || typeof title === "string") return title;
  return title[locale] ?? LOCALES.map((other) => title[other]).find(Boolean);
}

function titlesByLocale(title: WidgetTitle | undefined): Partial<Record<Locale, string>> {
  if (title === undefined) return {};
  if (typeof title !== "string") return { ...title };
  return Object.fromEntries(LOCALES.map((locale) => [locale, title]));
}

export const DashboardWidgetSchema = z
  .discriminatedUnion("kind", [
    z.object({
      id: WidgetIdSchema,
      kind: z.literal("metric"),
      title: WidgetTitleSchema.optional(),
      metric: z.enum(METRIC_IDS),
      span: SpanSchema,
      rows: RowsSchema,
      x: GridXSchema,
      y: GridYSchema,
    }),
    z.object({
      id: WidgetIdSchema,
      kind: z.literal("chart"),
      title: WidgetTitleSchema.optional(),
      dataset: z.enum(DATASET_IDS),
      headline: z.array(z.enum(METRIC_IDS)).min(1).max(3).optional(),
      filters: ChartFiltersSchema.optional(),
      spec: VegaLiteSpecSchema,
      span: SpanSchema,
      rows: RowsSchema,
      x: GridXSchema,
      y: GridYSchema,
    }),
    z.object({
      id: WidgetIdSchema,
      kind: z.literal("section"),
      title: WidgetTitleSchema.optional(),
      section: z.enum(SECTION_IDS),
      span: SpanSchema,
      rows: RowsSchema,
      x: GridXSchema,
      y: GridYSchema,
    }),
    z.object({
      id: WidgetIdSchema,
      kind: z.literal("custom"),
      title: WidgetTitleSchema,
      spec: CustomWidgetSpecSchema,
      span: SpanSchema,
      rows: RowsSchema,
      x: GridXSchema,
      y: GridYSchema,
    }),
  ])
  .superRefine((widget, ctx) => {
    if (widget.kind === "chart" && widget.filters && !TIME_SERIES_DATASETS.has(widget.dataset)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Range filters need a time series dataset: ${[...TIME_SERIES_DATASETS].join(", ")}`,
      });
    }
  });

export type DashboardWidget = z.infer<typeof DashboardWidgetSchema>;

export const DashboardLayoutSchema = z
  .object({ widgets: z.array(DashboardWidgetSchema).min(1).max(24) })
  .refine(
    (layout) => new Set(layout.widgets.map((widget) => widget.id)).size === layout.widgets.length,
    {
      message: "Widget ids must be unique",
    },
  );

export type DashboardLayout = z.infer<typeof DashboardLayoutSchema>;

function placementOf(widget: DashboardWidget) {
  const { id, span, rows, x, y } = widget;
  return Object.fromEntries(
    Object.entries({ id, span, rows, x, y }).filter(([, value]) => value !== undefined),
  ) as Pick<DashboardWidget, "id" | "span" | "rows" | "x" | "y">;
}

function sameContent(a: DashboardWidget, b: DashboardWidget): boolean {
  if (a.kind === "metric" && b.kind === "metric") return a.metric === b.metric;
  if (a.kind === "section" && b.kind === "section") return a.section === b.section;
  return false;
}

function keepingTitleOf(
  existing: DashboardWidget,
  next: DashboardWidget,
  defaultTitleOf: (widget: DashboardWidget) => string,
): DashboardWidget {
  const { title: _ignored, ...untitled } = next;
  const title = existing.title ?? (next.kind === "custom" ? defaultTitleOf(existing) : undefined);
  return (title ? { ...untitled, title } : untitled) as DashboardWidget;
}

export function applyWidgetChanges(
  current: readonly DashboardWidget[],
  upserts: readonly DashboardWidget[],
  removeIds: readonly string[],
  defaultTitleOf: (widget: DashboardWidget) => string,
): DashboardWidget[] {
  const removed = new Set(removeIds);
  const widgets = current.filter((widget) => !removed.has(widget.id));
  for (const upsert of upserts) {
    const index = widgets.findIndex(
      (widget) => widget.id === upsert.id || sameContent(widget, upsert),
    );
    const existing = widgets[index];
    if (index === -1 || !existing) widgets.push(upsert);
    else if (existing.kind !== upsert.kind)
      widgets[index] = keepingTitleOf(
        existing,
        { ...placementOf(existing), ...upsert, id: existing.id },
        defaultTitleOf,
      );
    else
      widgets[index] = keepingTitleOf(
        existing,
        { ...placementOf(existing), ...upsert, id: existing.id },
        defaultTitleOf,
      );
  }
  return widgets;
}

export interface WidgetSize {
  span: number;
  rows: number;
}

const SECTION_IDEAL_SIZE: Record<(typeof SECTION_IDS)[number], WidgetSize> = {
  balances: { span: 6, rows: 2 },
  leaks: { span: 6, rows: 2 },
  forecast: { span: 12, rows: 2 },
};

export function idealSize(widget: DashboardWidget): WidgetSize {
  if (
    widget.kind === "custom" &&
    datasetsInSpec(widget.spec as { elements: Record<string, unknown> }).length > 0
  )
    return { span: 6, rows: 2 };
  if (widget.kind === "metric" || widget.kind === "custom") return { span: 4, rows: 1 };
  if (widget.kind === "chart") return { span: 6, rows: 2 };
  return SECTION_IDEAL_SIZE[widget.section];
}

export function widgetRows(widget: DashboardWidget): number {
  return widget.rows ?? idealSize(widget).rows;
}

export function widgetSpan(widget: DashboardWidget): number {
  return widget.span ?? idealSize(widget).span;
}

export const GRID_COLUMNS = 12;
const MAX_GRID_ROWS = 100;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(value)));

export interface WidgetPlacement {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

function firstFreeRow(taken: Set<string>, x: number, w: number, h: number, fromY = 0): number {
  for (let y = fromY; y < MAX_GRID_ROWS; y++) {
    let free = true;
    for (let row = y; row < y + h && free; row++) {
      for (let column = x; column < x + w && free; column++) {
        free = !taken.has(`${column},${row}`);
      }
    }
    if (free) return y;
  }
  return MAX_GRID_ROWS;
}

function nearestFreeCell(taken: Set<string>, preferredX: number, w: number, h: number) {
  let best = { x: 0, y: MAX_GRID_ROWS };
  for (let x = 0; x <= GRID_COLUMNS - w; x++) {
    const y = firstFreeRow(taken, x, w, h);
    const closer = Math.abs(x - preferredX) < Math.abs(best.x - preferredX);
    if (y < best.y || (y === best.y && closer)) best = { x, y };
  }
  return best;
}

function occupy(taken: Set<string>, { x, y, w, h }: WidgetPlacement) {
  for (let row = y; row < y + h; row++) {
    for (let column = x; column < x + w; column++) taken.add(`${column},${row}`);
  }
}

export function arrangeWidgets(
  widgets: DashboardWidget[],
  { priorityId, minSpan = 1 }: { priorityId?: string; minSpan?: number } = {},
): WidgetPlacement[] {
  const taken = new Set<string>();
  const placed = new Map<string, WidgetPlacement>();
  const sized = widgets.map((widget, index) => ({
    widget,
    index,
    w: Math.min(GRID_COLUMNS, Math.max(widgetSpan(widget), minSpan)),
    h: widgetRows(widget),
  }));
  const positioned = sized
    .filter(({ widget }) => widget.x !== undefined && widget.y !== undefined)
    .sort(
      (a, b) =>
        (a.widget.y ?? 0) - (b.widget.y ?? 0) ||
        Number(b.widget.id === priorityId) - Number(a.widget.id === priorityId) ||
        (a.widget.x ?? 0) - (b.widget.x ?? 0) ||
        a.index - b.index,
    );
  const place = (id: string, cell: { x: number; y: number }, w: number, h: number) => {
    const placement = { id, ...cell, w, h };
    occupy(taken, placement);
    placed.set(id, placement);
  };
  for (const { widget, w, h } of positioned) {
    const x = clamp(widget.x ?? 0, 0, GRID_COLUMNS - w);
    const y = firstFreeRow(taken, x, w, h);
    place(widget.id, y <= (widget.y ?? 0) ? { x, y } : nearestFreeCell(taken, x, w, h), w, h);
  }
  for (const { widget, w, h } of sized) {
    if (!placed.has(widget.id)) place(widget.id, nearestFreeCell(taken, 0, w, h), w, h);
  }
  return widgets.map((widget) => placed.get(widget.id) as WidgetPlacement);
}

function withPositions(
  widgets: DashboardWidget[],
  priorityId: string,
  minSpan: number,
): DashboardLayout {
  const placements = arrangeWidgets(widgets, { priorityId, minSpan });
  return {
    widgets: widgets.map((widget, index) => ({
      ...widget,
      x: placements[index]?.x,
      y: placements[index]?.y,
    })),
  };
}

export function renameWidget(
  layout: DashboardLayout,
  id: string,
  title: string,
  locale: Locale,
): DashboardLayout {
  const trimmed = title.trim().slice(0, WIDGET_TITLE_MAX_LENGTH);
  const target = layout.widgets.find((widget) => widget.id === id);
  if (!target) return layout;
  const titles = typeof target.title === "string" && !trimmed ? {} : titlesByLocale(target.title);
  if (trimmed) titles[locale] = trimmed;
  else delete titles[locale];
  const hasTitle = Object.keys(titles).length > 0;
  if (target.kind === "custom" && !hasTitle) return layout;
  return {
    widgets: layout.widgets.map((widget) => {
      if (widget.id !== id) return widget;
      const { title: _previous, ...untitled } = widget;
      return (hasTitle ? { ...untitled, title: titles } : untitled) as DashboardWidget;
    }),
  };
}

export function removeWidget(layout: DashboardLayout, id: string): DashboardLayout {
  if (layout.widgets.length <= 1) return layout;
  return { widgets: layout.widgets.filter((widget) => widget.id !== id) };
}

export function restoreWidget(
  layout: DashboardLayout,
  widget: DashboardWidget,
  index: number,
): DashboardLayout {
  if (layout.widgets.some((existing) => existing.id === widget.id)) return layout;
  const widgets = [...layout.widgets];
  widgets.splice(Math.min(index, widgets.length), 0, widget);
  return { widgets };
}

export function placeWidget(
  layout: DashboardLayout,
  id: string,
  cell: { x: number; y: number },
  minSpan = 1,
): DashboardLayout {
  const current = arrangeWidgets(layout.widgets, { minSpan });
  return withPositions(
    layout.widgets.map((widget, index) =>
      widget.id === id
        ? {
            ...widget,
            x: clamp(cell.x, 0, GRID_COLUMNS - (current[index]?.w ?? widgetSpan(widget))),
            y: Math.max(0, Math.round(cell.y)),
          }
        : { ...widget, x: current[index]?.x, y: current[index]?.y },
    ),
    id,
    minSpan,
  );
}

export function resizeWidget(
  layout: DashboardLayout,
  id: string,
  size: WidgetSize,
  minSpan = 1,
): DashboardLayout {
  const current = arrangeWidgets(layout.widgets, { minSpan });
  return withPositions(
    layout.widgets.map((widget, index) => ({
      ...widget,
      x: current[index]?.x,
      y: current[index]?.y,
      ...(widget.id === id
        ? {
            span: clamp(size.span, Math.min(minSpan, GRID_COLUMNS), GRID_COLUMNS),
            rows: clamp(size.rows, 1, 6),
          }
        : {}),
    })),
    id,
    minSpan,
  );
}

export const DEFAULT_DASHBOARD_LAYOUT: DashboardLayout = {
  widgets: [
    {
      id: "free-cash",
      kind: "metric",
      metric: "freeCash",
      title: { es: "Dinero libre", en: "Free cash" },
    },
    {
      id: "daily-allowance",
      kind: "metric",
      metric: "dailyAllowance",
      title: { es: "Disponible por día", en: "Available per day" },
    },
    {
      id: "committed",
      kind: "metric",
      metric: "committed",
      title: { es: "Comprometido del ciclo", en: "Committed this cycle" },
    },
    {
      id: "spending-by-category",
      kind: "chart",
      dataset: "spendingByCategory",
      title: { es: "Gastos por categoría", en: "Spending by category" },
      spec: {
        mark: { type: "arc", tooltip: true },
        encoding: {
          theta: { field: "amount", type: "quantitative", stack: true },
          color: { field: "category", type: "nominal", title: null },
        },
      },
    },
    {
      id: "forecast-chart",
      kind: "chart",
      dataset: "forecast",
      title: { es: "Pronóstico", en: "Forecast" },
      spec: {
        mark: { type: "bar", tooltip: true },
        encoding: {
          x: { field: "cycle", type: "ordinal", title: null, axis: { labelAngle: 0 } },
          y: { field: "projectedFree", type: "quantitative", title: "USD" },
        },
      },
    },
    {
      id: "balances",
      kind: "section",
      section: "balances",
      title: { es: "Saldos", en: "Balances" },
    },
  ],
};
