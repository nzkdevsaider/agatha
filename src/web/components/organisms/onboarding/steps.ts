export const ONBOARDING_KEY = "agatha.onboarding";

export const STEPS = [
  "currency",
  "bank",
  "account",
  "categories",
  "obligations",
  "preferences",
  "ai",
  "card",
  "done",
] as const;

export type Step = (typeof STEPS)[number];

export const PROGRESS_SEGMENTS = 7;

export function resolveStep(
  stored: string | null,
  { hasAccount, hasBank }: { hasAccount: boolean; hasBank: boolean },
): Step {
  const known = STEPS.find((step) => step === stored);
  const beforeAccount = known === "currency" || known === "bank" || known === "account";
  if (!hasAccount) return beforeAccount ? known : "currency";
  return !known || beforeAccount ? "categories" : known;
}
