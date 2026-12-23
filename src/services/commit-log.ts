import { asc, desc, eq } from "drizzle-orm";
import { GENESIS_HASH, commitHash } from "../core/commit-chain";
import type { AgathaDbHandle } from "../db/client";
import { ledgerCommits, statementSnapshots, transactions } from "../db/schema";

export type CommitRow = typeof ledgerCommits.$inferSelect;

export interface CommitExtras {
  snapshotId?: string;
  obligationId?: string;
  obligationBefore?: string;
}

export function hashOfCommit(
  handle: AgathaDbHandle,
  commit: Pick<CommitRow, "operationId" | "snapshotId" | "obligationId" | "obligationBefore">,
  parentHash: string,
): string {
  const rows = handle.db
    .select()
    .from(transactions)
    .where(eq(transactions.operationId, commit.operationId))
    .orderBy(asc(transactions.id))
    .all()
    .map((row) => [
      row.id,
      row.accountId,
      row.type,
      row.amountCents,
      row.occurredOn,
      row.postedOn,
      row.payCycleId,
      row.description,
      row.transferGroupId,
      row.reversesId,
      row.replacesId,
    ]);
  const snapshot = commit.snapshotId
    ? handle.db
        .select()
        .from(statementSnapshots)
        .where(eq(statementSnapshots.id, commit.snapshotId))
        .get()
    : undefined;
  return commitHash(parentHash, [
    commit.operationId,
    rows,
    snapshot
      ? [
          snapshot.id,
          snapshot.accountId,
          snapshot.statementClosingDate,
          snapshot.projectedDebtCents,
          snapshot.actualStatementDebtCents,
          snapshot.deltaCents,
        ]
      : commit.snapshotId,
    commit.obligationId,
    commit.obligationBefore,
  ]);
}

export function sealCommit(handle: AgathaDbHandle, operationId: string, extras: CommitExtras = {}) {
  const existing = handle.db
    .select()
    .from(ledgerCommits)
    .where(eq(ledgerCommits.operationId, operationId))
    .get();
  const head = handle.db.select().from(ledgerCommits).orderBy(desc(ledgerCommits.seq)).get();
  const commit = {
    operationId,
    parentHash: existing?.parentHash ?? head?.hash ?? GENESIS_HASH,
    snapshotId: extras.snapshotId ?? existing?.snapshotId ?? null,
    obligationId: extras.obligationId ?? existing?.obligationId ?? null,
    obligationBefore: extras.obligationBefore ?? existing?.obligationBefore ?? null,
  };
  const hash = hashOfCommit(handle, commit, commit.parentHash);
  handle.db
    .insert(ledgerCommits)
    .values({ ...commit, hash, createdAt: new Date().toISOString() })
    .onConflictDoUpdate({ target: ledgerCommits.operationId, set: { ...commit, hash } })
    .run();
}
