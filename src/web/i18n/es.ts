import type { TranslationKey } from "./en";
import { accounts } from "./es/accounts";
import { assistant } from "./es/assistant";
import { banks } from "./es/banks";
import { cards } from "./es/cards";
import { categories } from "./es/categories";
import { common } from "./es/common";
import { dashboard } from "./es/dashboard";
import { notifications } from "./es/notifications";
import { obligations } from "./es/obligations";
import { records } from "./es/records";
import { settings } from "./es/settings";
import { subscriptions } from "./es/subscriptions";

export const es: Record<TranslationKey, string> = {
  ...common,
  ...dashboard,
  ...obligations,
  ...records,
  ...assistant,
  ...cards,
  ...accounts,
  ...banks,
  ...categories,
  ...subscriptions,
  ...settings,
  ...notifications,
};
