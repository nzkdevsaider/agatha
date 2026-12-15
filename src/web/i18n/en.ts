import { assistant } from "./en/assistant";
import { cards } from "./en/cards";
import { common } from "./en/common";
import { mission } from "./en/mission";
import { obligations } from "./en/obligations";
import { records } from "./en/records";

export const en = {
  ...common,
  ...mission,
  ...obligations,
  ...records,
  ...assistant,
  ...cards,
} as const;

export type TranslationKey = keyof typeof en;
