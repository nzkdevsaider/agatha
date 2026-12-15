import { assistant } from "./en/assistant";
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
} as const;

export type TranslationKey = keyof typeof en;
