export const AI_PAYLOAD_MAX_CHARS = 16_000;

const CHARS_PER_TOKEN = 4;

const PII_MASKS: Record<string, string> = {
  bank: "[REDACTED]",
  accountNumber: "****",
  last4: "****",
  holderName: "[REDACTED]",
  externalFitId: "[REDACTED]",
};

export interface BudgetedPayload<T> {
  data: T;
  truncated: boolean;
  estimatedTokens: number;
  omitted?: Record<string, number>;
}

type ArrayRef = { path: string; items: unknown[]; chars: number };

function collectArrays(value: unknown, path: string, found: ArrayRef[]): void {
  if (Array.isArray(value)) {
    if (value.length > 0) {
      found.push({ path: path || "$", items: value, chars: JSON.stringify(value).length });
    }
    value.forEach((item, index) => collectArrays(item, `${path}[${index}]`, found));
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      collectArrays(child, path ? `${path}.${key}` : key, found);
    }
  }
}

export function enforcePayloadBudget<T>(
  payload: T,
  maxChars = AI_PAYLOAD_MAX_CHARS,
): BudgetedPayload<T> {
  const fullLength = JSON.stringify(payload).length;
  if (fullLength <= maxChars) {
    return {
      data: payload,
      truncated: false,
      estimatedTokens: Math.ceil(fullLength / CHARS_PER_TOKEN),
    };
  }

  const data = structuredClone(payload);
  let length = fullLength;
  const omitted: Record<string, number> = {};

  while (length > maxChars) {
    const arrays: ArrayRef[] = [];
    collectArrays(data, "", arrays);
    arrays.sort((a, b) => b.chars - a.chars);
    const largest = arrays[0];
    if (!largest) break;
    const runnerUpChars = arrays[1]?.chars ?? 0;
    while (length > maxChars && largest.items.length > 0 && largest.chars >= runnerUpChars) {
      const removed = largest.items.pop();
      const removedChars =
        (JSON.stringify(removed) ?? "null").length + (largest.items.length > 0 ? 1 : 0);
      length -= removedChars;
      largest.chars -= removedChars;
      omitted[largest.path] = (omitted[largest.path] ?? 0) + 1;
    }
  }

  return {
    data,
    truncated: true,
    estimatedTokens: Math.ceil(length / CHARS_PER_TOKEN),
    omitted,
  };
}

export function redactPii<T>(value: T): T {
  if (Array.isArray(value)) return value.map(redactPii) as T;
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      key in PII_MASKS && child !== null && child !== undefined ? PII_MASKS[key] : redactPii(child),
    ]),
  ) as T;
}

export function toAiPayload<T>(payload: T, options: { redactPii: boolean }): BudgetedPayload<T> {
  return enforcePayloadBudget(options.redactPii ? redactPii(payload) : payload);
}
