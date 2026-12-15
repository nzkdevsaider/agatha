import type { CivilDate } from "./calendar";
import { invalid } from "./errors";
import { type Cents, cents } from "./money";

export interface ParsedOfxTransaction {
  fitId: string;
  refNum: string | null;
  postedOn: CivilDate;
  amountCents: Cents;
  memo: string;
  suggestedType: "Income" | "RealExpense" | "Transfer";
  suggestedCategory: string;
  suggestedCounterpartyType: "CreditCard" | "Savings" | null;
}

export interface ParsedOfxStatement {
  bankId: string | null;
  bankAccountId: string | null;
  accountType: string | null;
  currency: string;
  ledgerBalanceCents: Cents | null;
  transactions: ParsedOfxTransaction[];
}

function extractTagValue(block: string, tag: string): string | null {
  const regex = new RegExp(`<${tag}>([^<\\r\\n]+)`, "i");
  const match = block.match(regex);
  return match?.[1]?.trim() ?? null;
}

function parseOfxDate(raw: string | null, fitId: string): CivilDate {
  const match = raw?.match(/^(\d{4})(\d{2})(\d{2})/);
  if (!match) {
    throw invalid("INVALID_OFX_FORMAT", `Transaction ${fitId} has no valid DTPOSTED date`);
  }
  return `${match[1]}-${match[2]}-${match[3]}` as CivilDate;
}

function parseOfxAmountCents(raw: string | null): Cents {
  if (!raw) return cents(0);
  const cleaned = raw.replace(/,/g, "").trim();
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) {
    throw invalid("INVALID_OFX_FORMAT", `Invalid OFX TRNAMT: ${raw}`);
  }
  return cents(Math.round(parsed * 100));
}

function classifyOfxTransaction(
  amountCents: Cents,
  memo: string,
): {
  suggestedType: "Income" | "RealExpense" | "Transfer";
  suggestedCategory: string;
  suggestedCounterpartyType: "CreditCard" | "Savings" | null;
} {
  const upper = memo.toUpperCase();
  if (amountCents > 0) {
    const isPayroll =
      upper.includes("ACH") || upper.includes("FACTU") || upper.includes("PLANILLA");
    return {
      suggestedType: "Income",
      suggestedCategory: isPayroll ? "Payroll" : "Income",
      suggestedCounterpartyType: null,
    };
  }

  if (
    upper.includes("PAGO VISA") ||
    upper.includes("PAGO MASTERCARD") ||
    upper.includes("PAGO TARJETA")
  ) {
    return {
      suggestedType: "Transfer",
      suggestedCategory: "Debt",
      suggestedCounterpartyType: "CreditCard",
    };
  }

  if (upper.includes("ENTRE CUENTAS") || upper.includes("AHORRO")) {
    return {
      suggestedType: "Transfer",
      suggestedCategory: "Savings",
      suggestedCounterpartyType: "Savings",
    };
  }

  if (upper.includes("CASA") || upper.includes("HOGAR") || upper.includes("SUPER")) {
    return {
      suggestedType: "RealExpense",
      suggestedCategory: "Household",
      suggestedCounterpartyType: null,
    };
  }

  if (
    upper.includes("MAS APP") ||
    upper.includes("INTERNET") ||
    upper.includes("NATURGY") ||
    upper.includes("ENSA") ||
    upper.includes("LUZ")
  ) {
    return {
      suggestedType: "RealExpense",
      suggestedCategory: "Utilities",
      suggestedCounterpartyType: null,
    };
  }

  if (upper.includes("SMART FIT") || upper.includes("GYM")) {
    return {
      suggestedType: "RealExpense",
      suggestedCategory: "Health",
      suggestedCounterpartyType: null,
    };
  }

  return {
    suggestedType: "RealExpense",
    suggestedCategory: "Discretionary",
    suggestedCounterpartyType: null,
  };
}

export function parseOfx(rawText: string): ParsedOfxStatement {
  if (!rawText || !rawText.toUpperCase().includes("<OFX>")) {
    throw invalid("INVALID_OFX_FORMAT", "INVALID_OFX_FORMAT");
  }

  const bankId = extractTagValue(rawText, "BANKID") ?? extractTagValue(rawText, "ORG");
  const bankAccountId = extractTagValue(rawText, "ACCTID");
  const accountType = extractTagValue(rawText, "ACCTTYPE");
  const currency = extractTagValue(rawText, "CURDEF") ?? "USD";
  const balAmtRaw = extractTagValue(rawText, "BALAMT");
  const ledgerBalanceCents = balAmtRaw !== null ? parseOfxAmountCents(balAmtRaw) : null;

  const trnRegex = /<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi;
  const transactions: ParsedOfxTransaction[] = [];

  for (const match of rawText.matchAll(trnRegex)) {
    const block = match[1] ?? "";
    const fitId = extractTagValue(block, "FITID");
    const trnAmtRaw = extractTagValue(block, "TRNAMT");
    if (!fitId || trnAmtRaw === null) continue;

    const amountCents = parseOfxAmountCents(trnAmtRaw);
    if (amountCents === 0) continue;

    const postedOn = parseOfxDate(extractTagValue(block, "DTPOSTED"), fitId);
    const refNum = extractTagValue(block, "REFNUM");
    const memo =
      extractTagValue(block, "MEMO") ?? extractTagValue(block, "NAME") ?? `Bank Tx ${fitId}`;
    const classification = classifyOfxTransaction(amountCents, memo);

    transactions.push({
      fitId,
      refNum,
      postedOn,
      amountCents,
      memo,
      ...classification,
    });
  }

  return {
    bankId,
    bankAccountId,
    accountType,
    currency,
    ledgerBalanceCents,
    transactions,
  };
}
