import { z } from "zod";

export const CivilDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected civil date YYYY-MM-DD");

export const PayCycleIdSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-(Q15|Q30)$/, "Expected payCycleId YYYY-MM-Q15 or YYYY-MM-Q30");

export const CentsSchema = z.number().int().safe();

export const TransactionTypeSchema = z.enum([
  "Income",
  "RealExpense",
  "Transfer",
  "ReconciliationAdjustment",
]);

export const AccountTypeSchema = z.enum(["Checking", "Savings", "CreditCard"]);

export const CreateTransactionInputSchema = z.object({
  accountId: z.string().min(1),
  counterpartyAccountId: z.string().min(1).optional(),
  type: TransactionTypeSchema,
  amountCents: CentsSchema.refine((v) => v !== 0, "amountCents must be non-zero"),
  category: z.string().min(1).max(64),
  description: z.string().min(1).max(240),
  occurredOn: CivilDateSchema,
  postedOn: CivilDateSchema.optional(),
  payCycleId: PayCycleIdSchema.optional(),
  receiptId: z.string().min(1).optional(),
  obligationId: z.string().min(1).optional(),
});

export type CreateTransactionInput = z.infer<typeof CreateTransactionInputSchema>;

export const PayObligationInputSchema = z.object({
  actualCents: CentsSchema.positive(),
  paidOn: CivilDateSchema,
  accountId: z.string().min(1),
  counterpartyAccountId: z.string().min(1).optional(),
  receiptId: z.string().min(1).optional(),
  notes: z.string().max(240).optional(),
});

export type PayObligationInput = z.infer<typeof PayObligationInputSchema>;

export const ReconcileCreditCardInputSchema = z.object({
  accountId: z.string().min(1),
  statementClosingDate: CivilDateSchema,
  actualStatementDebtCents: CentsSchema.nonnegative(),
  notes: z.string().max(240).optional(),
});

export type ReconcileCreditCardInput = z.infer<typeof ReconcileCreditCardInputSchema>;

export const ProposalPayloadSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_transaction"),
    data: CreateTransactionInputSchema,
  }),
  z.object({
    action: z.literal("pay_obligation"),
    obligationId: z.string().min(1),
    data: PayObligationInputSchema,
  }),
  z.object({
    action: z.literal("reconcile_credit_card"),
    data: ReconcileCreditCardInputSchema,
  }),
]);

export type ProposalPayload = z.infer<typeof ProposalPayloadSchema>;

export const CreateProposalInputSchema = z.object({
  idempotencyKey: z.string().min(4).max(128),
  source: z.enum(["ai", "mobile_capture"]),
  modelId: z.string().max(80).optional(),
  summary: z.string().min(1).max(240),
  payload: ProposalPayloadSchema,
  baseLedgerRevision: z.number().int().nonnegative().optional(),
});

export type CreateProposalInput = z.infer<typeof CreateProposalInputSchema>;

export const MobileCaptureInputSchema = z.object({
  idempotencyKey: z.string().min(4).max(128).optional(),
  amountCents: CentsSchema.positive(),
  category: z.string().min(1).max(64).default("Discretionary"),
  description: z.string().min(1).max(240),
  accountId: z.string().min(1).default("acc-checking"),
  occurredOn: CivilDateSchema.optional(),
  receiptId: z.string().min(1).optional(),
});

export type MobileCaptureInput = z.infer<typeof MobileCaptureInputSchema>;

export const QueryTransactionsFilterSchema = z.object({
  payCycleId: PayCycleIdSchema.optional(),
  accountId: z.string().optional(),
  type: TransactionTypeSchema.optional(),
  limit: z.number().int().min(1).max(50).default(25),
  offset: z.number().int().nonnegative().default(0),
});

export type QueryTransactionsFilter = z.infer<typeof QueryTransactionsFilterSchema>;

export const UpdateTemplateInputSchema = z.object({
  expectedCents: CentsSchema.nonnegative().optional(),
  dueDay: z.number().int().min(1).max(31).optional(),
  isActive: z.boolean().optional(),
});

export type UpdateTemplateInput = z.infer<typeof UpdateTemplateInputSchema>;
