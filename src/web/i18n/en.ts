import { accounts } from "./en/accounts";
import { assistant } from "./en/assistant";
import { banks } from "./en/banks";
import { cards } from "./en/cards";
import { categories } from "./en/categories";
import { common } from "./en/common";
import { dashboard } from "./en/dashboard";
import { notifications } from "./en/notifications";
import { obligations } from "./en/obligations";
import { onboarding } from "./en/onboarding";
import { records } from "./en/records";
import { settings } from "./en/settings";
import { subscriptions } from "./en/subscriptions";

export const en = {
  ...common,
  ...dashboard,
  ...obligations,
  ...onboarding,
  ...records,
  ...assistant,
  ...cards,
  ...accounts,
  ...banks,
  ...categories,
  ...subscriptions,
  ...settings,
  ...notifications,
} as const;

export type TranslationKey = keyof typeof en;
