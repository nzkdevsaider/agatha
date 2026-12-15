import { describe, expect, test } from "bun:test";
import { cents } from "../../src/core/money";
import { parseOfx } from "../../src/core/ofx";

const SAMPLE_BG_OFX = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
ENCODING:USASCII

<OFX>
<SIGNONMSGSRSV1>
<SONRS>
<FI><ORG>BG<FID>BG</FI>
</SONRS>
</SIGNONMSGSRSV1>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<CURDEF>USD
<BANKACCTFROM>
<BANKID>BG
<ACCTID>04-57-98-959993-0
<ACCTTYPE>CHECKING
</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>OTHER
<DTPOSTED>20261215211609.000
<TRNAMT>-13.96
<FITID>1143663678
<REFNUM>1143663678
<MEMO>PAGO YAPPY BG A Mas App
</STMTTRN>
<STMTTRN>
<TRNTYPE>OTHER
<DTPOSTED>20261215211609.000
<TRNAMT>-181.13
<FITID>1143526130
<MEMO>BANCA MOVIL PAGO VISA 4931-23XX-XXXX-0890
</STMTTRN>
<STMTTRN>
<TRNTYPE>OTHER
<DTPOSTED>20261215211609.000
<TRNAMT>-40.0
<FITID>1143534364
<MEMO>BANCA MOVIL TRANSFERENCIA ENTRE CUENTAS
</STMTTRN>
<STMTTRN>
<TRNTYPE>OTHER
<DTPOSTED>20261215211609.000
<TRNAMT>1377.17
<FITID>1142740412
<MEMO>ACH - FACTU, S.A.
</STMTTRN>
</BANKTRANLIST>
<LEDGERBAL>
<BALAMT>3.4
</LEDGERBAL>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

describe("pure OFX SGML/XML parser for Panama banks (Banco General)", () => {
  test("parses header, balance, FITIDs, amounts in cents, and auto-classifies transactions", () => {
    const parsed = parseOfx(SAMPLE_BG_OFX);
    expect(parsed.bankId).toBe("BG");
    expect(parsed.bankAccountId).toBe("04-57-98-959993-0");
    expect(parsed.currency).toBe("USD");
    expect(parsed.ledgerBalanceCents).toBe(cents(340));
    expect(parsed.transactions).toHaveLength(4);

    expect(parsed.transactions[0]).toMatchObject({
      fitId: "1143663678",
      postedOn: "2026-12-15",
      amountCents: cents(-1396),
      suggestedType: "RealExpense",
      suggestedCategory: "Utilities",
    });

    expect(parsed.transactions[1]).toMatchObject({
      fitId: "1143526130",
      amountCents: cents(-18113),
      suggestedType: "Transfer",
      suggestedCategory: "Debt",
      suggestedCounterpartyType: "CreditCard",
    });

    expect(parsed.transactions[2]).toMatchObject({
      fitId: "1143534364",
      amountCents: cents(-4000),
      suggestedType: "Transfer",
      suggestedCategory: "Savings",
      suggestedCounterpartyType: "Savings",
    });

    expect(parsed.transactions[3]).toMatchObject({
      fitId: "1142740412",
      amountCents: cents(137717),
      suggestedType: "Income",
      suggestedCategory: "Payroll",
    });
  });

  test("rejects non-OFX input", () => {
    expect(() => parseOfx("not an ofx file")).toThrow("INVALID_OFX_FORMAT");
  });
});
