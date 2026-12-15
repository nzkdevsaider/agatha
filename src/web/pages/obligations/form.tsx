import { type ReactNode, useId } from "react";
import type { TranslationKey } from "../../i18n/en";

export const controlClass =
  "w-full min-w-0 rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-fg placeholder:text-muted-foreground disabled:opacity-50";

export const primaryButtonClass =
  "rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50";

export const secondaryButtonClass =
  "rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm hover:bg-elevated disabled:opacity-50";

export const dangerButtonClass =
  "rounded-lg bg-danger px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50";

const SYSTEM_TYPE_KEYS: Record<string, TranslationKey> = {
  services: "obligations.typeSystem.services",
  subscriptions: "obligations.typeSystem.subscriptions",
  cards: "obligations.typeSystem.cards",
};

export function localizeTypeName(
  t: (key: TranslationKey) => string,
  slug: string,
  fallbackName: string,
): string {
  const key = SYSTEM_TYPE_KEYS[slug];
  return key ? t(key) : fallbackName;
}

export function dollarsToCents(text: string): number | null {
  if (text.trim() === "") return null;
  const cents = Math.round(Number(text) * 100);
  return Number.isFinite(cents) ? cents : null;
}

export const autofocus = { autoFocus: true };

export function Field({
  label,
  children,
}: {
  label: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5 text-sm">
      <label htmlFor={id} className="text-muted-foreground">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

export function ErrorAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
      {message}
    </p>
  );
}
