import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight,
  Building2,
  CreditCard,
  Landmark,
  LayoutDashboard,
  ListChecks,
  Repeat,
  ScrollText,
  SlidersHorizontal,
  Tags,
} from "lucide-react";
import type { ComponentType } from "react";
import type { TranslationKey } from "../i18n/en";
import type { DashboardView } from "../lib/api";
import { AuditPage } from "../pages/AuditPage";
import { CycleObligations } from "../pages/CycleObligations";
import { DashboardPage } from "../pages/DashboardPage";
import { RulesPage } from "../pages/RulesPage";
import { TabularLedger } from "../pages/TabularLedger";
import { AccountsPage } from "../pages/accounts/AccountsPage";
import { BanksPage } from "../pages/banks/BanksPage";
import { CardsPage } from "../pages/cards/CardsPage";
import { CategoriesPage } from "../pages/categories/CategoriesPage";
import { SubscriptionsPage } from "../pages/subscriptions/SubscriptionsPage";

export interface ScreenProps {
  dashboard: DashboardView;
  onMutated: () => Promise<void>;
}

export interface WebModule {
  id: string;
  labelKey: TranslationKey;
  icon: LucideIcon;
  path: string;
  Screen: ComponentType<ScreenProps>;
  aliases?: string[];
  children?: WebModule[];
}

const dashboardModule: WebModule = {
  id: "dashboard",
  labelKey: "nav.dashboard",
  icon: LayoutDashboard,
  path: "dashboard",
  aliases: ["mission"],
  Screen: DashboardPage,
};

export const webModules: WebModule[] = [
  dashboardModule,
  {
    id: "obligations",
    labelKey: "nav.obligations",
    icon: ListChecks,
    path: "obligations",
    Screen: CycleObligations,
    children: [
      {
        id: "cards",
        labelKey: "nav.cards",
        icon: CreditCard,
        path: "cards",
        Screen: CardsPage,
      },
      {
        id: "subscriptions",
        labelKey: "nav.subscriptions",
        icon: Repeat,
        path: "subscriptions",
        Screen: SubscriptionsPage,
      },
    ],
  },
  {
    id: "movements",
    labelKey: "nav.movements",
    icon: ArrowLeftRight,
    path: "movements",
    Screen: TabularLedger,
    aliases: ["ledger"],
  },
  {
    id: "accounts",
    labelKey: "nav.accounts",
    icon: Landmark,
    path: "accounts",
    Screen: AccountsPage,
    children: [
      {
        id: "banks",
        labelKey: "nav.banks",
        icon: Building2,
        path: "banks",
        Screen: BanksPage,
      },
    ],
  },
  {
    id: "categories",
    labelKey: "nav.categories",
    icon: Tags,
    path: "categories",
    Screen: CategoriesPage,
  },
  {
    id: "rules",
    labelKey: "nav.rules",
    icon: SlidersHorizontal,
    path: "rules",
    Screen: RulesPage,
  },
  {
    id: "audit",
    labelKey: "nav.audit",
    icon: ScrollText,
    path: "audit",
    Screen: AuditPage,
  },
];

const flatModules = webModules.flatMap((module) => [module, ...(module.children ?? [])]);

export function findModuleByHash(hash: string): WebModule {
  const path = hash.replace(/^#\/?/, "").split("?")[0] ?? "";
  return (
    flatModules.find((module) => module.path === path || module.aliases?.includes(path)) ??
    dashboardModule
  );
}
