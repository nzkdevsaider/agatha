import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import { cents } from "../../src/core/money";
import { runIntegrityCheck } from "../../src/db/client";
import { auditEvents } from "../../src/db/schema";
import { ProposalError } from "../../src/services/proposal-service";
import { createAtomicBackup } from "../../src/storage/backup";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

describe("services: ledger, proposals, audit trail, PII redaction, and atomic backup", () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  afterEach(() => {
    env.cleanup();
  });

  test("idempotent proposal creation, stale-revision rejection, refresh approval, and audit log", () => {
    // Seed Dec 15 income ($1,428.00)
    env.ledgerService.commitTransaction(
      {
        accountId: "acc-checking",
        type: "Income",
        amountCents: 142800,
        category: "Payroll",
        description: "Dec 15 Vacation + Decimo",
        occurredOn: "2026-12-15",
      },
      "user",
    );

    const p1 = env.proposalService.createProposal({
      idempotencyKey: "key-coffee-1",
      source: "ai",
      modelId: "gemini-2.5",
      summary: "Log coffee purchase $4.50",
      payload: {
        action: "create_transaction",
        data: {
          accountId: "acc-checking",
          type: "RealExpense",
          amountCents: 450,
          category: "Discretionary",
          description: "Coffee in David",
          occurredOn: "2026-12-15",
        },
      },
    });
    expect(p1.created).toBe(true);
    expect(p1.preview.deltaBalances["acc-checking"]).toBe(cents(-450));

    // Identical retry returns existing proposal (200 semantics)
    const p1Retry = env.proposalService.createProposal({
      idempotencyKey: "key-coffee-1",
      source: "ai",
      modelId: "gemini-2.5",
      summary: "Log coffee purchase $4.50",
      payload: {
        action: "create_transaction",
        data: {
          accountId: "acc-checking",
          type: "RealExpense",
          amountCents: 450,
          category: "Discretionary",
          description: "Coffee in David",
          occurredOn: "2026-12-15",
        },
      },
    });
    expect(p1Retry.created).toBe(false);
    expect(p1Retry.proposal.id).toBe(p1.proposal.id);

    // Different payload with same idempotencyKey throws IDEMPOTENCY_CONFLICT
    expect(() =>
      env.proposalService.createProposal({
        idempotencyKey: "key-coffee-1",
        source: "ai",
        summary: "Tampered amount",
        payload: {
          action: "create_transaction",
          data: {
            accountId: "acc-checking",
            type: "RealExpense",
            amountCents: 9999,
            category: "Discretionary",
            description: "Coffee in David",
            occurredOn: "2026-12-15",
          },
        },
      }),
    ).toThrow(ProposalError);

    // Second proposal created at same baseLedgerRevision = 1
    const p2 = env.proposalService.createProposal({
      idempotencyKey: "key-savings-1",
      source: "ai",
      modelId: "local-qwen",
      summary: "Transfer $40 to savings",
      payload: {
        action: "create_transaction",
        data: {
          accountId: "acc-checking",
          counterpartyAccountId: "acc-savings",
          type: "Transfer",
          amountCents: 4000,
          category: "Savings",
          description: "Q15 savings",
          occurredOn: "2026-12-15",
        },
      },
    });

    // Approving p1 advances revision to 2
    const approved1 = env.proposalService.approveProposal(p1.proposal.id);
    expect(approved1.ledgerRevision).toBe(2);

    // Approving p2 without refreshing revision fails with STALE_REVISION
    expect(() => env.proposalService.approveProposal(p2.proposal.id)).toThrow(ProposalError);

    // Re-approving p2 with expectedRevision = 2 succeeds
    const approved2 = env.proposalService.approveProposal(p2.proposal.id, { expectedRevision: 2 });
    expect(approved2.ledgerRevision).toBe(3);

    const balances = env.ledgerService.getAccountBalances();
    expect(balances["acc-checking"]).toBe(cents(142800 - 450 - 4000));
    expect(balances["acc-savings"]).toBe(cents(2000 + 4000));

    const audits = env.handle.db.select().from(auditEvents).all();
    expect(audits.length).toBe(3);
    expect(audits.every((a) => a.invariantCheckPassed)).toBe(true);
  });

  test("redacts PII for cloud AI profiles and performs atomic VACUUM INTO backup", () => {
    const cloudSummary = env.queryService.getCycleSummary({
      today: "2026-12-15",
      redactPii: true,
    });
    const checking = cloudSummary.accounts.find((a) => a.id === "acc-checking");
    expect(checking?.bank).toBe("[REDACTED]");
    expect(checking?.accountNumber).toBe("****");

    expect(runIntegrityCheck(env.handle.sqlite).ok).toBe(true);

    const backup = createAtomicBackup({
      handle: env.handle,
      dataDir: env.dataDir,
      backupDir: env.backupDir,
    });
    expect(fs.existsSync(backup.dbSnapshotPath)).toBe(true);
  });
});
