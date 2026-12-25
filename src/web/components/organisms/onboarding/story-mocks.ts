import type { DashboardView, TemplateView } from "@/lib/api";
import { accounts, banks, cards, categories, obligationTypes, templates } from "@/stories/fixtures";
import type { DashboardWidget } from "../../../../core/dashboard";

const freeCash: DashboardWidget = { id: "free-cash", kind: "metric", metric: "freeCash" };

export const generatedCard: DashboardWidget = {
  id: "days-left",
  kind: "metric",
  metric: "dailyAllowance",
  title: { en: "Per day", es: "Por día" },
};

function metric(id: string, value: number) {
  const term = { id: "a", symbol: "A", unit: "money", value, label: id, sources: [] };
  return {
    id,
    symbol: "M",
    unit: "money",
    description: id,
    value,
    verified: true,
    expr: { kind: "term", id: "a" },
    terms: [term],
    text: id,
  };
}

export const dashboardWith = (widgets: DashboardWidget[]) =>
  ({
    today: "2026-12-18",
    layout: { widgets },
    metrics: {
      freeCash: metric("freeCash", 120_000),
      dailyAllowance: metric("dailyAllowance", 10_000),
    },
    summary: { unpaidCommittedCents: 0, priorCycleUnpaidCents: 0 },
    creditCards: [],
    accounts,
  }) as unknown as DashboardView;

export function onboardingApi({ startsWithAccount = false } = {}) {
  let hasAccount = startsWithAccount;
  let saved: TemplateView[] = [];
  let widgets = [freeCash];
  let created: unknown[] = [];
  return {
    "GET /api/accounts": () => ({ items: hasAccount ? accounts : [] }),
    "POST /api/accounts": () => {
      hasAccount = true;
      return accounts[0];
    },
    "GET /api/banks": { items: [] },
    "POST /api/banks": { ...banks[0], name: "Banco Nuevo" },
    "GET /api/categories": () => ({ items: created }),
    "POST /api/categories": async (request: Request) => {
      const { name } = await request.json();
      const category = { ...categories[0], id: `cat-${created.length}`, name, isActive: true };
      created = [...created, category];
      return category;
    },
    "GET /api/templates": () => ({ items: saved }),
    "POST /api/templates": async (request: Request) => {
      const body = await request.json();
      saved = [...saved, { ...templates[0], ...body, id: "tpl-new", isActive: true }];
      return saved.at(-1);
    },
    "GET /api/obligation-types": { items: obligationTypes },
    "GET /api/cards": { items: cards },
    "POST /api/cards": { item: cards[0] },
    "DELETE /api/templates/*": () => {
      saved = [];
      return { id: "tpl-new", isActive: false };
    },
    "PATCH /api/settings": {},
    "GET /api/ai/config": {
      provider: "ollama",
      baseUrl: "http://localhost:11434/v1",
      model: "llama3.2",
      hasApiKey: false,
      redactPii: true,
      profiles: {},
    },
    "PATCH /api/ai/config": {
      provider: "ollama",
      baseUrl: "http://localhost:11434/v1",
      model: "llama3.2",
      hasApiKey: false,
      redactPii: true,
      profiles: {},
    },
    "POST /api/ai/models": { items: [] },
    "POST /api/ai/test": { ok: true, availableModels: [] },
    "GET /api/dashboard": () => dashboardWith(widgets),
    "POST /api/ai/chat": () => {
      widgets = [freeCash, generatedCard];
      return { reply: "Done", toolsUsed: ["set_dashboard_layout"], stagedProposals: [] };
    },
  };
}
