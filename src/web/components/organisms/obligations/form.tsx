import type { TranslationKey } from "@/i18n/en";

const SYSTEM_TYPE_KEYS: Record<string, TranslationKey> = {
  services: "obligations.typeSystem.services",
  subscriptions: "obligations.typeSystem.subscriptions",
  cards: "obligations.typeSystem.cards",
  accounts: "obligations.typeSystem.accounts",
};

export function localizeTypeName(
  t: (key: TranslationKey) => string,
  slug: string,
  fallbackName: string,
): string {
  const key = SYSTEM_TYPE_KEYS[slug];
  return key ? t(key) : fallbackName;
}
