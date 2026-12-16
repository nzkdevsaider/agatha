import { accounts } from "./en/accounts";
import { assistant } from "./en/assistant";
import { banks } from "./en/banks";
import { cards } from "./en/cards";
import { categories } from "./en/categories";
import { common } from "./en/common";
import { mission } from "./en/mission";
import { notifications } from "./en/notifications";
import { obligations } from "./en/obligations";
import { records } from "./en/records";
import { settings } from "./en/settings";
import { subscriptions } from "./en/subscriptions";

export const en = {
  ...common,
  ...mission,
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
} as const;

export type TranslationKey = keyof typeof en;
