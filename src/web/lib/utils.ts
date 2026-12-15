import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatMoney(amountCents: number): string {
  const negative = amountCents < 0;
  const abs = Math.abs(amountCents);
  const dollars = Math.floor(abs / 100);
  const cents = abs % 100;
  const formatted = `${dollars.toLocaleString("en-US")}.${String(cents).padStart(2, "0")}`;
  return negative ? `-$${formatted}` : `$${formatted}`;
}
