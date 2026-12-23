import { asc, eq, inArray } from "drizzle-orm";
import { GENESIS_HASH } from "../core/commit-chain";
import { cancels, isReversalEntry } from "../core/duplicates";
import { conflict, notFound } from "../core/errors";
import { assertLedgerInvariants } from "../core/ledger";
import type { AgathaDbHandle } from "../db/client";
import {
  auditEvents,
  cycleObligations,
  ledgerCommits,
  ledgerMeta,
  statementSnapshots,
  transactions,
} from "../db/schema";
import { type CommitRow, hashOfCommit, sealCommit } from "./commit-log";
import { LedgerService } from "./ledger-service";

export const UNPAID_OBLIGATION = {
  actualCents: null,
  status: "Upcoming",
  transactionId: null,
  receiptId: null,
  paidOn: null,
  tentativeDismissed: false,
};

export class LedgerHistory {
  private readonly ledger: LedgerService;

  constructor(
    private readonly handle: AgathaDbHandle,
    private readonly backup: (kind: "initial" | "change") => void,
  ) {
    this.ledger = new LedgerService(handle);
  }

  list() {
    const chain = this.chain();
    const rows = this.handle.db.select().from(transactions).all();
    const byOperation = new Map<string | null, typeof rows>();
    for (const row of rows) {
      byOperation.set(row.operationId, [...(byOperation.get(row.operationId) ?? []), row]);
    }
    return {
      head: chain.at(-1)?.hash ?? null,
      verification: this.verify(),
      commits: [...chain].reverse().map((commit) => ({
        operationId: commit.operationId,
        hash: commit.hash,
        createdAt: byOperation.get(commit.operationId)?.[0]?.createdAt ?? commit.createdAt,
        movements: (byOperation.get(commit.operationId) ?? []).map((row) => ({
          id: row.id,
          accountId: row.accountId,
          amountCents: row.amountCents,
          description: row.description,
          occurredOn: row.occurredOn,
          transferGroupId: row.transferGroupId,
        })),
      })),
    };
  }

  verify() {
    let parent = GENESIS_HASH;
    let brokenOperationId: string | null = null;
    const sealed = new Set<string>();
    for (const commit of this.chain()) {
      sealed.add(commit.operationId);
      if (
        !brokenOperationId &&
        (commit.parentHash !== parent || hashOfCommit(this.handle, commit, parent) !== commit.hash)
      ) {
        brokenOperationId = commit.operationId;
      }
      parent = commit.hash;
    }
    const orphans = this.handle.db
      .select({ operationId: transactions.operationId })
      .from(transactions)
      .all()
      .filter((row) => !row.operationId || !sealed.has(row.operationId)).length;
    return { ok: !brokenOperationId && orphans === 0, brokenOperationId, orphans };
  }

  drop(operationId: string, expectedHead: string) {
    return this.remove(expectedHead, (chain) => [this.find(chain, operationId)]);
  }

  resetTo(operationId: string, expectedHead: string) {
    return this.remove(expectedHead, (chain) =>
      chain.slice(chain.indexOf(this.find(chain, operationId)) + 1),
    );
  }

  initialize() {
    if (this.chain().length > 0) return;
    if (!this.handle.db.select({ id: transactions.id }).from(transactions).get()) return;
    this.backup("initial");
    this.handle.sqlite
      .transaction(() => {
        this.eraseRevertPairs();
        this.linkEarlierReversals();
        this.sealEarlierRows();
        this.bumpRevision();
      })
      .immediate();
  }

  private chain(): CommitRow[] {
    return this.handle.db.select().from(ledgerCommits).orderBy(asc(ledgerCommits.seq)).all();
  }

  private find(chain: CommitRow[], operationId: string) {
    const commit = chain.find((candidate) => candidate.operationId === operationId);
    if (!commit) throw notFound("COMMIT_NOT_FOUND", `Commit not found: ${operationId}`);
    return commit;
  }

  private remove(expectedHead: string, select: (chain: CommitRow[]) => CommitRow[]) {
    this.assertRemovable(expectedHead, select);
    this.backup("change");
    return this.handle.sqlite
      .transaction(() => {
        const { chain, targets, rows } = this.assertRemovable(expectedHead, select);
        const before = this.ledger.getAccountBalances();
        for (const commit of [...targets].reverse()) this.undo(commit);
        if (rows.length > 0) {
          this.handle.db
            .delete(transactions)
            .where(
              inArray(
                transactions.id,
                rows.map((row) => row.id),
              ),
            )
            .run();
        }
        this.rechain(chain.filter((commit) => !targets.includes(commit)));
        this.bumpRevision();
        this.audit(targets, rows, before);
        assertLedgerInvariants(this.ledger.getAllLedgerEntries());
        return { removed: targets.length, head: this.chain().at(-1)?.hash ?? null };
      })
      .immediate();
  }

  private assertRemovable(expectedHead: string, select: (chain: CommitRow[]) => CommitRow[]) {
    const chain = this.chain();
    if (chain.at(-1)?.hash !== expectedHead) {
      throw conflict("STALE_HEAD", "The history changed after it was read");
    }
    if (!this.verify().ok) {
      throw conflict("CHAIN_BROKEN", "The history does not match its hashes");
    }
    const targets = select(chain);
    const operations = new Set(targets.map((commit) => commit.operationId));
    const all = this.handle.db.select().from(transactions).all();
    const rows = all.filter((row) => operations.has(row.operationId as string));
    const removed = new Set(rows.map((row) => row.id));
    const dependsOnRemoved = all.some(
      (row) =>
        !removed.has(row.id) &&
        (removed.has(row.reversesId ?? "") || removed.has(row.replacesId ?? "")),
    );
    const laterPaymentChange = targets.some((target) =>
      chain.some(
        (commit) =>
          commit.seq > target.seq &&
          !targets.includes(commit) &&
          target.obligationId !== null &&
          commit.obligationId === target.obligationId,
      ),
    );
    const touched = new Set(rows.map((row) => row.accountId));
    const snapshots = this.handle.db.select().from(statementSnapshots).all();
    for (const snapshot of snapshots) {
      if (targets.some((commit) => commit.snapshotId === snapshot.id)) {
        touched.add(snapshot.accountId);
      }
    }
    const firstRemoved = Math.min(...targets.map((commit) => commit.seq));
    const laterReconciliation = chain.some(
      (commit) =>
        commit.seq > firstRemoved &&
        !targets.includes(commit) &&
        snapshots.some(
          (snapshot) => snapshot.id === commit.snapshotId && touched.has(snapshot.accountId),
        ),
    );
    const unsealedReconciliation = snapshots.some(
      (snapshot) =>
        touched.has(snapshot.accountId) &&
        !chain.some((commit) => commit.snapshotId === snapshot.id) &&
        rows.some((row) => snapshot.createdAt >= row.createdAt),
    );
    const revivesUntrackedPayment = rows.some(
      (row) =>
        row.description.startsWith("Payment reversal: ") &&
        !removed.has(row.reversesId ?? "") &&
        !targets.find((commit) => commit.operationId === row.operationId)?.obligationId,
    );
    if (
      dependsOnRemoved ||
      laterPaymentChange ||
      laterReconciliation ||
      unsealedReconciliation ||
      revivesUntrackedPayment
    ) {
      throw conflict("DEPENDENT_COMMIT", "A later commit depends on this one");
    }
    return { chain, targets, rows };
  }

  private undo(commit: CommitRow) {
    if (commit.obligationId && commit.obligationBefore) {
      this.handle.db
        .update(cycleObligations)
        .set(JSON.parse(commit.obligationBefore))
        .where(eq(cycleObligations.id, commit.obligationId))
        .run();
    }
    if (commit.snapshotId) {
      this.handle.db
        .delete(statementSnapshots)
        .where(eq(statementSnapshots.id, commit.snapshotId))
        .run();
    }
    this.handle.db.delete(ledgerCommits).where(eq(ledgerCommits.seq, commit.seq)).run();
  }

  private rechain(chain: CommitRow[]) {
    let parentHash = GENESIS_HASH;
    for (const commit of chain) {
      const hash = hashOfCommit(this.handle, commit, parentHash);
      this.handle.db
        .update(ledgerCommits)
        .set({ parentHash, hash })
        .where(eq(ledgerCommits.seq, commit.seq))
        .run();
      parentHash = hash;
    }
  }

  private bumpRevision() {
    this.handle.db
      .update(ledgerMeta)
      .set({ revision: this.ledger.getLedgerRevision() + 1, updatedAt: new Date().toISOString() })
      .where(eq(ledgerMeta.id, 1))
      .run();
  }

  private audit(
    targets: CommitRow[],
    rows: Array<typeof transactions.$inferSelect>,
    before: Record<string, number>,
  ) {
    this.handle.db
      .insert(auditEvents)
      .values({
        traceId: `tr-${crypto.randomUUID()}`,
        actor: "user:ui",
        action: "ledger:delete_commits",
        entityType: "ledger_commit",
        entityId: targets[0]?.operationId ?? "none",
        ledgerRevision: this.ledger.getLedgerRevision(),
        beforeBalancesJson: JSON.stringify(before),
        afterBalancesJson: JSON.stringify(this.ledger.getAccountBalances()),
        detailsJson: JSON.stringify({
          commits: targets.map((commit) => commit.hash),
          movements: rows.map((row) => row.id),
        }),
        invariantCheckPassed: true,
        createdAt: new Date().toISOString(),
      })
      .run();
  }

  private eraseRevertPairs() {
    const rows = this.handle.db.select().from(transactions).all();
    const byId = new Map(rows.map((row) => [row.id, row]));
    const recorded = new Set([
      ...this.handle.db
        .select()
        .from(cycleObligations)
        .all()
        .map((obligation) => obligation.transactionId),
      ...this.handle.db
        .select()
        .from(statementSnapshots)
        .all()
        .map((snapshot) => snapshot.adjustmentTransactionId),
    ]);
    const pairs = rows.flatMap((reversal) => {
      const original = byId.get(reversal.reversesId ?? "");
      return original && reversal.description.startsWith("Revert: ")
        ? [{ reversal, original }]
        : [];
    });
    const linkedElsewhere = (id: string, own?: string) =>
      rows.some((row) => row.id !== own && (row.reversesId === id || row.replacesId === id));
    const groupOf = (row: (typeof rows)[number]) => row.transferGroupId ?? row.id;
    const kept = new Set(
      pairs
        .filter(
          ({ reversal, original }) =>
            recorded.has(reversal.id) ||
            recorded.has(original.id) ||
            linkedElsewhere(reversal.id) ||
            linkedElsewhere(original.id, reversal.id) ||
            original.reversesId ||
            original.replacesId,
        )
        .map(({ original }) => groupOf(original)),
    );
    const ids = pairs
      .filter(({ original }) => !kept.has(groupOf(original)))
      .flatMap(({ reversal, original }) => [reversal.id, original.id]);
    if (ids.length === 0) return;
    this.handle.db.delete(transactions).where(inArray(transactions.id, ids)).run();
  }

  private linkEarlierReversals() {
    const rows = this.handle.db
      .select()
      .from(transactions)
      .orderBy(asc(transactions.createdAt))
      .all();
    const taken = new Set(rows.flatMap((row) => row.reversesId ?? []));
    for (const reversal of rows.filter((row) => !row.reversesId && isReversalEntry(row))) {
      const original = [...rows]
        .reverse()
        .find((row) => !taken.has(row.id) && !isReversalEntry(row) && cancels(reversal, row));
      if (!original) continue;
      taken.add(original.id);
      this.handle.db
        .update(transactions)
        .set({ reversesId: original.id })
        .where(eq(transactions.id, reversal.id))
        .run();
    }
  }

  private sealEarlierRows() {
    const rows = this.handle.db
      .select()
      .from(transactions)
      .orderBy(asc(transactions.createdAt))
      .all();
    const operations = new Set<string>();
    for (const row of rows) {
      const operationId = row.operationId ?? `legacy-${row.transferGroupId ?? row.id}`;
      if (!row.operationId) {
        this.handle.db
          .update(transactions)
          .set({ operationId })
          .where(eq(transactions.id, row.id))
          .run();
      }
      operations.add(operationId);
    }
    const snapshots = this.handle.db.select().from(statementSnapshots).all();
    const obligations = this.handle.db.select().from(cycleObligations).all();
    for (const operationId of operations) {
      const ids = new Set(
        rows.filter((row) => (row.operationId ?? "") === operationId).map((r) => r.id),
      );
      const obligation = obligations.find((ob) => ids.has(ob.transactionId ?? ""));
      sealCommit(this.handle, operationId, {
        snapshotId: snapshots.find((snap) => ids.has(snap.adjustmentTransactionId ?? ""))?.id,
        ...(obligation
          ? { obligationId: obligation.id, obligationBefore: JSON.stringify(UNPAID_OBLIGATION) }
          : {}),
      });
    }
  }
}
