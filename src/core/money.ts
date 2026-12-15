export type Cents = number & { readonly __brand: "Cents" };

export function cents(value: number): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`Expected safe integer cents, received: ${value}`);
  }
  return value as Cents;
}

export function addCents(a: Cents, b: Cents): Cents {
  return cents(a + b);
}

export function subCents(a: Cents, b: Cents): Cents {
  return cents(a - b);
}

export function sumCents(values: readonly Cents[]): Cents {
  let total = 0;
  for (const v of values) {
    total += v;
  }
  return cents(total);
}

/**
 * Multiplies an integer cent amount by basis points (100 bps = 1%) using HALF_UP rounding.
 */
export function multiplyBps(amount: Cents, bps: number): Cents {
  if (!Number.isSafeInteger(bps)) {
    throw new RangeError(`Expected integer basis points, received: ${bps}`);
  }
  const sign = amount < 0 ? -1 : 1;
  const absProduct = Math.abs(amount) * bps;
  const rounded = Math.floor((absProduct + 5000) / 10000);
  return cents(sign * rounded);
}

/**
 * Divides an integer cent amount into `parts` buckets, distributing remainder cents
 * (+1 or -1) to the first `|remainder|` buckets.
 */
export function allocateEvenly(amount: Cents, parts: number): Cents[] {
  if (!Number.isSafeInteger(parts) || parts <= 0) {
    throw new RangeError(`Expected positive integer parts, received: ${parts}`);
  }
  const base = Math.trunc(amount / parts);
  const remainder = amount - base * parts;
  const step = remainder >= 0 ? 1 : -1;
  const absRem = Math.abs(remainder);

  return Array.from({ length: parts }, (_, idx) => cents(base + (idx < absRem ? step : 0)));
}

export function formatUsd(amount: Cents): string {
  const negative = amount < 0;
  const abs = Math.abs(amount);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  const formatted = `${dollars.toLocaleString("en-US")}.${String(rem).padStart(2, "0")}`;
  return negative ? `-$${formatted}` : `$${formatted}`;
}
