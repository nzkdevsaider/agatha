import { eq } from "drizzle-orm";
import { invalid } from "../core/errors";
import { parseOfx } from "../core/ofx";
import type { OfxCommitRequest } from "../core/schemas";
import type { AgathaDbHandle } from "../db/client";
import { accounts, transactions } from "../db/schema";
import type { AuditService } from "./audit-service";
import { type LedgerService, newOperationId } from "./ledger-service";
import { storedCurrency } from "./settings-service";

type TransactionRow = typeof transactions.$inferSelect;

const IMPORT_ACTOR = "user:ofx_import";

export class ImportService {
  constructor(
    private readonly handle: AgathaDbHandle,
    private readonly ledgerService: LedgerService,
    private readonly audit?: AuditService,
  ) {}

  previewOfx(rawContent: string, accountId: string) {
    let parsed: ReturnType<typeof parseOfx>;
    try {
      parsed = parseOfx(rawContent, storedCurrency(this.handle));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Invalid OFX file";
      throw invalid("INVALID_OFX", message);
    }

    const accountRows = this.handle.db.select().from(accounts).all();
    const creditCardId = accountRows.find((a) => a.type === "CreditCard")?.id ?? null;
    const savingsId = accountRows.find((a) => a.type === "Savings")?.id ?? null;

    const existingTxs = this.handle.db
      .select()
      .from(transactions)
      .where(eq(transactions.accountId, accountId))
      .all();
    const byFitId = new Map(
      existingTxs
        .filter((tx) => tx.externalFitId !== null)
        .map((tx) => [tx.externalFitId as string, tx]),
    );

    const items = parsed.transactions.map((tx) => {
      const exactMatch = byFitId.get(tx.fitId);
      const fuzzyMatches = exactMatch
        ? []
        : existingTxs
            .filter(
              (ex) =>
                Math.abs(ex.amountCents) === Math.abs(tx.amountCents) &&
                ex.occurredOn === tx.postedOn,
            )
            .slice(0, 3);

      const duplicateStatus: "new" | "exact_fitid" | "potential_duplicate" = exactMatch
        ? "exact_fitid"
        : fuzzyMatches.length > 0
          ? "potential_duplicate"
          : "new";
      const matchedTx: TransactionRow | null = exactMatch ?? fuzzyMatches[0] ?? null;
      const suggestedCounterpartyAccountId =
        tx.suggestedType === "Transfer"
          ? tx.suggestedCounterpartyType === "CreditCard"
            ? creditCardId
            : savingsId
          : null;

      return {
        ...tx,
        suggestedCounterpartyAccountId,
        duplicateStatus,
        defaultDecision: (duplicateStatus === "new" ? "import" : "skip") as "import" | "skip",
        matchedExisting: matchedTx
          ? {
              id: matchedTx.id,
              occurredOn: matchedTx.occurredOn,
              amountCents: matchedTx.amountCents,
              description: matchedTx.description,
              type: matchedTx.type,
              externalFitId: matchedTx.externalFitId,
            }
          : null,
      };
    });

    return {
      accountId,
      bankId: parsed.bankId,
      bankAccountId: parsed.bankAccountId,
      currency: parsed.currency,
      ledgerBalanceCents: parsed.ledgerBalanceCents,
      items,
    };
  }

  commitOfx(request: OfxCommitRequest, actor = "user:ui") {
    const run = this.handle.sqlite.transaction(() => {
      let importedCount = 0;
      let replacedCount = 0;
      let skippedCount = 0;
      const createdTransactionIds: string[] = [];

      const operationId = newOperationId();
      request.items.forEach((item, index) => {
        if (item.decision === "skip") {
          skippedCount++;
          return;
        }
        if (item.decision === "replace" && item.replaceTransactionId) {
          const reversed = this.ledgerService.reverseTransactionInTx(item.replaceTransactionId, {
            occurredOn: item.postedOn,
            descriptionPrefix: "OFX replace reversal",
            actor: IMPORT_ACTOR,
            asReconciliation: true,
            operationId,
          });
          if (reversed) replacedCount++;
        }
        const commitRes = this.ledgerService.commitTransactionInTx(
          {
            accountId: request.accountId,
            counterpartyAccountId:
              item.type === "Transfer" ? (item.counterpartyAccountId ?? undefined) : undefined,
            type: item.type,
            amountCents: Math.abs(item.amountCents),
            category: item.category,
            description: item.description,
            occurredOn: item.postedOn,
            externalFitId:
              item.decision === "keep_distinct"
                ? `${item.fitId}-distinct-${Date.now()}-${index}`
                : item.fitId,
          },
          IMPORT_ACTOR,
          undefined,
          operationId,
          {
            replacesId:
              item.decision === "replace" ? (item.replaceTransactionId ?? undefined) : undefined,
          },
        );
        createdTransactionIds.push(commitRes.transactionId);
        importedCount++;
      });

      return { importedCount, replacedCount, skippedCount, createdTransactionIds };
    });

    const result = run.immediate();
    this.audit?.record({
      actor,
      action: "import:ofx",
      outcome: "ok",
      entityType: "import",
      entityId: request.accountId,
      details: {
        importedCount: result.importedCount,
        replacedCount: result.replacedCount,
        skippedCount: result.skippedCount,
      },
    });
    return result;
  }
}
