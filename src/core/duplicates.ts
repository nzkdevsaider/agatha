const WINDOW_DAYS = 2;
const DAY_MS = 86_400_000;

export const DUPLICATES_NOTE = "Already registered, not staged:";

export function duplicateWindow(dates: string[]): { from: string; to: string } {
  const times = dates.map((date) => Date.parse(date));
  const civil = (time: number) => new Date(time).toISOString().slice(0, 10);
  return {
    from: civil(Math.min(...times) - WINDOW_DAYS * DAY_MS),
    to: civil(Math.max(...times) + WINDOW_DAYS * DAY_MS),
  };
}

export interface Movement {
  accountId: string;
  amountCents: number;
  occurredOn: string;
  description: string;
}

const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY_MS;

type LedgerRow = Movement & {
  type: string;
  id?: string;
  reversesId?: string | null;
  payCycleId?: string;
  createdAt?: string;
};

export const cancels = (reversal: LedgerRow, movement: LedgerRow) =>
  reversal.accountId === movement.accountId &&
  reversal.amountCents === -movement.amountCents &&
  REVERSAL_DESCRIPTION.test(reversal.description) &&
  reversal.description.replace(REVERSAL_DESCRIPTION, "") === movement.description &&
  (!reversal.description.startsWith("Payment reversal: ") ||
    reversal.payCycleId === movement.payCycleId) &&
  (reversal.createdAt && movement.createdAt
    ? reversal.createdAt >= movement.createdAt
    : reversal.occurredOn >= movement.occurredOn);

export function withoutReversed<T extends LedgerRow>(
  movements: T[],
  isReversal: (movement: T) => boolean = (m) => m.type === "ReconciliationAdjustment",
): T[] {
  const linked = movements.filter((m) => m.reversesId);
  const undone = new Set(linked.map((m) => m.reversesId));
  const reverted = new Set(linked.filter((m) => !undone.has(m.id)).map((m) => m.reversesId));
  const unlinked = movements.filter((m) => isReversal(m) && !m.reversesId);
  return movements.filter((movement) => {
    if (isReversal(movement) || movement.reversesId || reverted.has(movement.id)) return false;
    const index = unlinked.findIndex((reversal) => cancels(reversal, movement));
    if (index === -1) return true;
    unlinked.splice(index, 1);
    return false;
  });
}

const REVERSAL_DESCRIPTION = /^(Payment reversal|OFX replace reversal|Revert): /;

export const isReversalEntry = (movement: { type: string; description: string }) =>
  movement.type === "ReconciliationAdjustment" && REVERSAL_DESCRIPTION.test(movement.description);

export function findDuplicates<C extends Movement, E extends Movement>(
  candidates: C[],
  existing: E[],
): { fresh: C[]; duplicates: Array<{ candidate: C; match: E }> } {
  const distance = (candidate: C, other: E) => daysApart(other.occurredOn, candidate.occurredOn);
  const reachable = new Map(
    candidates.map((candidate) => [
      candidate,
      existing
        .filter(
          (other) =>
            other.accountId === candidate.accountId &&
            other.amountCents === candidate.amountCents &&
            distance(candidate, other) <= WINDOW_DAYS,
        )
        .sort((a, b) => distance(candidate, a) - distance(candidate, b)),
    ]),
  );
  const nearest = (candidate: C) => {
    const match = reachable.get(candidate)?.[0];
    return match ? distance(candidate, match) : Number.POSITIVE_INFINITY;
  };
  const owners = new Map<E, C>();
  const claim = (candidate: C, visited: Set<E>): boolean =>
    (reachable.get(candidate) ?? []).some((other) => {
      if (visited.has(other)) return false;
      visited.add(other);
      const owner = owners.get(other);
      if (owner && !claim(owner, visited)) return false;
      owners.set(other, candidate);
      return true;
    });
  for (const candidate of [...candidates].sort((a, b) => nearest(a) - nearest(b))) {
    claim(candidate, new Set());
  }
  const matches = new Map([...owners].map(([other, candidate]) => [candidate, other]));
  return {
    fresh: candidates.filter((candidate) => !matches.has(candidate)),
    duplicates: candidates.flatMap((candidate) => {
      const match = matches.get(candidate);
      return match ? [{ candidate, match }] : [];
    }),
  };
}
