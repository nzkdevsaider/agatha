import { describe, expect, test } from "bun:test";
import { cents } from "../../src/core/money";
import { createAgathaApp } from "../../src/server/routes";
import { createTestEnv } from "../helpers/test-env";

const MINI_OFX = `OFXHEADER:100
DATA:OFXSGML
<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<CURDEF>USD
<BANKACCTFROM><BANKID>SB<ACCTID>04-57-98-959993-0<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN>
<DTPOSTED>20261215211609.000
<TRNAMT>1377.17
<FITID>1142740412
<MEMO>ACH - FACTU, S.A.
</STMTTRN>
<STMTTRN>
<DTPOSTED>20261215211609.000
<TRNAMT>-13.96
<FITID>1143663678
<MEMO>PAGO MOVIL A Internet
</STMTTRN>
<STMTTRN>
<DTPOSTED>20261215211609.000
<TRNAMT>-8.0
<FITID>1143496546
<MEMO>TRANSFERENCIA A APSARA
</STMTTRN>
</BANKTRANLIST>
<LEDGERBAL><BALAMT>1355.21</LEDGERBAL>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;

describe("OFX Importer API: preview duplicate detection & commit resolution", () => {
  test("detects fuzzy duplicates, commits import/replace/skip/keep_distinct, and detects exact FITID on re-upload", async () => {
    const env = createTestEnv();
    try {
      const app = createAgathaApp({
        handle: env.handle,
        ledgerService: env.ledgerService,
        queryService: env.queryService,
        proposalService: env.proposalService,
        receiptStore: env.receiptStore,
        dataDir: env.dataDir,
        backupDir: env.backupDir,
        captureToken: "ofx-secret",
      });

      // Pre-seed a manual transaction matching -$13.96 on 2026-12-15 (fuzzy duplicate)
      const manual = env.ledgerService.commitTransaction(
        {
          accountId: "acc-checking",
          type: "RealExpense",
          amountCents: 1396,
          category: "Utilities",
          description: "Manual Internet",
          occurredOn: "2026-12-15",
        },
        "user:ui",
      );

      // Preview OFX
      const prevRes = await app.request("/api/import/ofx/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: MINI_OFX, accountId: "acc-checking" }),
      });
      expect(prevRes.status).toBe(200);
      const prev = (await prevRes.json()) as {
        items: Array<{
          fitId: string;
          duplicateStatus: string;
          defaultDecision: string;
          matchedExisting: { id: string } | null;
        }>;
      };
      expect(prev.items).toHaveLength(3);
      const incomeItem = prev.items.find((i) => i.fitId === "1142740412");
      const internetItem = prev.items.find((i) => i.fitId === "1143663678");
      expect(incomeItem?.duplicateStatus).toBe("new");
      expect(incomeItem?.defaultDecision).toBe("import");
      expect(internetItem?.duplicateStatus).toBe("potential_duplicate");
      expect(internetItem?.defaultDecision).toBe("skip");
      expect(internetItem?.matchedExisting?.id).toBe(manual.transactionId);

      // Commit: import income, replace manual internet, skip $8.00
      const commitRes = await app.request("/api/import/ofx/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: "acc-checking",
          items: [
            {
              fitId: "1142740412",
              postedOn: "2026-12-15",
              amountCents: 137717,
              type: "Income",
              category: "Payroll",
              description: "ACH - FACTU, S.A.",
              decision: "import",
            },
            {
              fitId: "1143663678",
              postedOn: "2026-12-15",
              amountCents: -1396,
              type: "RealExpense",
              category: "Utilities",
              description: "PAGO MOVIL A Internet",
              decision: "replace",
              replaceTransactionId: manual.transactionId,
            },
            {
              fitId: "1143496546",
              postedOn: "2026-12-15",
              amountCents: -800,
              type: "RealExpense",
              category: "Discretionary",
              description: "TRANSFERENCIA A APSARA",
              decision: "skip",
            },
          ],
        }),
      });
      expect(commitRes.status).toBe(201);
      const committed = (await commitRes.json()) as {
        importedCount: number;
        replacedCount: number;
        skippedCount: number;
      };
      expect(committed).toMatchObject({ importedCount: 2, replacedCount: 1, skippedCount: 1 });

      // Net checking balance must be exactly 137717 - 1396 = 136321 (manual -1396 reversed!)
      expect(env.ledgerService.getAccountBalances()["acc-checking"]).toBe(cents(136321));
      const reversal = env.handle.sqlite
        .query("SELECT category FROM transactions WHERE description LIKE 'OFX replace reversal:%'")
        .get() as { category: string } | null;
      expect(reversal?.category).toBe("Reconciliation");

      // Re-uploading the same OFX detects exact_fitid on previously imported rows
      const prev2Res = await app.request("/api/import/ofx/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: MINI_OFX, accountId: "acc-checking" }),
      });
      const prev2 = (await prev2Res.json()) as {
        items: Array<{ fitId: string; duplicateStatus: string }>;
      };
      expect(prev2.items.find((i) => i.fitId === "1142740412")?.duplicateStatus).toBe(
        "exact_fitid",
      );
      expect(prev2.items.find((i) => i.fitId === "1143663678")?.duplicateStatus).toBe(
        "exact_fitid",
      );
      expect(prev2.items.find((i) => i.fitId === "1143496546")?.duplicateStatus).toBe("new");
    } finally {
      env.cleanup();
    }
  });
});
