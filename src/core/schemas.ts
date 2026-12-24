import { z } from "zod";
import { parseCivilDate, parsePayCycleId } from "./calendar";
import { LOCALES } from "./locales";

const parses = (parse: (value: string) => unknown) => (value: string) => {
  try {
    parse(value);
    return true;
  } catch {
    return false;
  }
};

export const CategoryNameSchema = z.string().trim().min(1).max(64);

export const CivilDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected civil date YYYY-MM-DD")
  .refine(parses(parseCivilDate), "Date does not exist on the calendar");

export const PayCycleIdSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-(Q15|Q30)$/, "Expected payCycleId YYYY-MM-Q15 or YYYY-MM-Q30")
  .refine(parses(parsePayCycleId), "Pay cycle month must be between 01 and 12");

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
  category: CategoryNameSchema,
  description: z.string().min(1).max(240),
  occurredOn: CivilDateSchema,
  postedOn: CivilDateSchema.optional(),
  payCycleId: PayCycleIdSchema.optional(),
  receiptId: z.string().min(1).optional(),
  obligationId: z.string().min(1).optional(),
  externalFitId: z.string().min(1).max(128).optional(),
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

export const AttachObligationReceiptInputSchema = z.object({
  receiptId: z.string().min(1),
});

export const ObligationStatusSchema = z.enum([
  "Upcoming",
  "Due",
  "GracePeriod",
  "Overdue",
  "PaidUnverified",
  "PaidWithProof",
  "Reconciled",
]);

export const ObligationHistoryQuerySchema = z.object({
  from: CivilDateSchema.optional(),
  to: CivilDateSchema.optional(),
  payCycleId: PayCycleIdSchema.optional(),
  beforePayCycleId: PayCycleIdSchema.optional(),
  status: ObligationStatusSchema.optional(),
  today: CivilDateSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().nonnegative().default(0),
});

export type ObligationHistoryQuery = z.infer<typeof ObligationHistoryQuerySchema>;

export const ReconcileCreditCardInputSchema = z.object({
  accountId: z.string().min(1),
  statementClosingDate: CivilDateSchema,
  actualStatementDebtCents: CentsSchema.nonnegative(),
  notes: z.string().max(240).optional(),
});

export type ReconcileCreditCardInput = z.infer<typeof ReconcileCreditCardInputSchema>;

export const CategoryRenameSchema = z.object({
  categoryId: z.string().min(1),
  name: CategoryNameSchema,
});

export const CategoryAssignmentSchema = z.object({
  transactionId: z.string().min(1),
  category: CategoryNameSchema,
});

export const UpdateCategoriesInputSchema = z
  .object({
    renames: z.array(CategoryRenameSchema).max(100).default([]),
    assignments: z.array(CategoryAssignmentSchema).max(500).default([]),
  })
  .refine((data) => data.renames.length + data.assignments.length > 0, {
    message: "Provide at least one rename or assignment",
  });

export type UpdateCategoriesInput = z.infer<typeof UpdateCategoriesInputSchema>;

export const BankNameSchema = z.string().trim().min(1).max(80);

const AccountNumberSchema = z
  .string()
  .trim()
  .max(34)
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9 -]*$/,
    "Account number accepts letters, digits, spaces and hyphens",
  );

export const CreateAccountInputSchema = z.object({
  name: z.string().min(1).max(80),
  type: AccountTypeSchema,
  openingBalanceCents: CentsSchema.default(0),
  provider: z.string().max(40).nullable().optional(),
  bank: z.string().max(80).nullable().optional(),
  accountNumber: AccountNumberSchema.nullable().optional(),
  dueDay: z.number().int().min(1).max(31).nullable().optional(),
  closingDay: z.number().int().min(1).max(31).nullable().optional(),
  monthlyInterestBps: z.number().int().min(0).max(5000).nullable().optional(),
});

export type CreateAccountInput = z.infer<typeof CreateAccountInputSchema>;

export const UpdateAccountInputSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  provider: z.string().max(40).nullable().optional(),
  bank: z.string().max(80).nullable().optional(),
  accountNumber: AccountNumberSchema.nullable().optional(),
  dueDay: z.number().int().min(1).max(31).nullable().optional(),
  closingDay: z.number().int().min(1).max(31).nullable().optional(),
  monthlyInterestBps: z.number().int().min(0).max(5000).nullable().optional(),
});

export type UpdateAccountInput = z.infer<typeof UpdateAccountInputSchema>;

export const AccountUpdateSchema = UpdateAccountInputSchema.extend({
  accountId: z.string().min(1),
});

export const BankRenameSchema = z.object({
  bankId: z.string().min(1),
  name: BankNameSchema,
});

export const UpdateAccountsInputSchema = z
  .object({
    createBanks: z.array(BankNameSchema).max(20).default([]),
    bankRenames: z.array(BankRenameSchema).max(20).default([]),
    createAccounts: z.array(CreateAccountInputSchema).max(20).default([]),
    accountUpdates: z.array(AccountUpdateSchema).max(50).default([]),
  })
  .refine(
    (data) =>
      data.createBanks.length +
        data.bankRenames.length +
        data.createAccounts.length +
        data.accountUpdates.length >
      0,
    { message: "Provide at least one account or bank change" },
  );

export type UpdateAccountsInput = z.infer<typeof UpdateAccountsInputSchema>;

export const ProposalPayloadSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_transaction"),
    data: CreateTransactionInputSchema,
  }),
  z.object({
    action: z.literal("create_transactions"),
    data: z.object({ transactions: z.array(CreateTransactionInputSchema).min(1).max(50) }),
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
  z.object({
    action: z.literal("update_categories"),
    data: UpdateCategoriesInputSchema,
  }),
  z.object({
    action: z.literal("update_accounts"),
    data: UpdateAccountsInputSchema,
  }),
]);

export type ProposalPayload = z.infer<typeof ProposalPayloadSchema>;

export const ProposalSourceSchema = z.enum(["ai", "mobile_capture"]);

export type ProposalSource = z.infer<typeof ProposalSourceSchema>;

export const CreateProposalRequestSchema = z.object({
  idempotencyKey: z.string().min(4).max(128),
  modelId: z.string().max(80).optional(),
  summary: z.string().min(1).max(240),
  payload: ProposalPayloadSchema,
  baseLedgerRevision: z.number().int().nonnegative().optional(),
});

export type CreateProposalRequest = z.infer<typeof CreateProposalRequestSchema>;

export const CreateProposalInputSchema = CreateProposalRequestSchema.extend({
  source: ProposalSourceSchema,
});

export type CreateProposalInput = z.infer<typeof CreateProposalInputSchema>;

export const ApproveProposalBodySchema = z.object({
  expectedRevision: z.number().int().nonnegative().optional(),
});

export const ProposalListQuerySchema = z.object({
  status: z.enum(["pending", "approved", "rejected", "superseded"]).optional().catch(undefined),
  limit: z
    .string()
    .optional()
    .transform((raw) =>
      raw === undefined ? undefined : Math.trunc(Math.min(Math.max(Number(raw) || 20, 1), 50)),
    ),
});

export const ProjectionQuerySchema = z.object({
  startCycleId: PayCycleIdSchema.optional(),
  cycles: z.coerce
    .number()
    .transform((value) => Math.min(Math.max(value, 1), 24))
    .default(6),
});

export const AuditQuerySchema = z.object({
  actor: z.string().min(1).optional(),
  outcome: z.enum(["ok", "error"]).optional().catch(undefined),
  action: z.string().min(1).optional(),
  entityType: z.string().min(1).optional(),
  traceId: z.string().min(1).optional(),
  limit: z.coerce.number().default(50),
  offset: z.coerce.number().default(0),
});

export const MobileCaptureInputSchema = z.object({
  idempotencyKey: z.string().min(4).max(128).optional(),
  amountCents: CentsSchema.positive(),
  category: CategoryNameSchema.default("Discretionary"),
  description: z.string().min(1).max(240),
  accountId: z.string().min(1).default("acc-checking"),
  occurredOn: CivilDateSchema.optional(),
  receiptId: z.string().min(1).optional(),
});

export type MobileCaptureInput = z.infer<typeof MobileCaptureInputSchema>;

export const NO_BANK_FILTER = "__none__";

export const QueryTransactionsFilterSchema = z.object({
  payCycleId: PayCycleIdSchema.optional(),
  accountId: z.string().optional(),
  type: TransactionTypeSchema.optional(),
  from: CivilDateSchema.optional(),
  to: CivilDateSchema.optional(),
  q: z.string().trim().min(1).max(100).optional(),
  obligationTypeId: z.string().min(1).optional(),
  cardId: z.string().min(1).optional(),
  subscriptionId: z.string().min(1).optional(),
  category: CategoryNameSchema.optional(),
  bank: z.string().trim().min(1).max(80).optional(),
  sort: z.enum(["occurred", "recorded"]).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(25),
  offset: z.coerce.number().int().nonnegative().default(0),
});

export type QueryTransactionsFilter = z.infer<typeof QueryTransactionsFilterSchema>;

export const AiTransactionsQuerySchema = QueryTransactionsFilterSchema.omit({ sort: true }).extend({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .transform((value) => Math.min(value, 50))
    .default(25),
});

const RuleCarryoverFieldsSchema = z.object({
  name: z.string().trim().min(1).max(120),
  targetMonth: z.number().int().min(1).max(12),
  targetHalf: z.enum(["Q15", "Q30"]),
  expectedCurrentCycleNetCents: CentsSchema.nonnegative(),
  expectedNextCycleReserveCents: CentsSchema.nonnegative(),
  releaseDay: z.number().int().min(1).max(31),
  isActive: z.boolean(),
});

export const CreateRuleCarryoverInputSchema = RuleCarryoverFieldsSchema.extend({
  isActive: z.boolean().default(true),
});

export type CreateRuleCarryoverInput = z.infer<typeof CreateRuleCarryoverInputSchema>;

export const UpdateRuleCarryoverInputSchema = RuleCarryoverFieldsSchema.partial().refine(
  (obj) => Object.keys(obj).length > 0,
  "At least one field must be provided",
);

export type UpdateRuleCarryoverInput = z.infer<typeof UpdateRuleCarryoverInputSchema>;

export const CardAccountInlineSchema = CreateAccountInputSchema.extend({
  type: z.enum(["CreditCard", "Checking"]).default("CreditCard"),
});

export type CardAccountInlineInput = z.infer<typeof CardAccountInlineSchema>;

export const CreateTemplateInputSchema = z.object({
  name: z.string().min(1).max(100),
  type: z.enum(["RealExpense", "Transfer"]),
  category: CategoryNameSchema,
  expectedCents: CentsSchema.nonnegative(),
  assignedCycle: z.enum(["Q15", "Q30"]),
  dueDay: z.number().int().min(1).max(31),
  cadence: z.enum(["semi_monthly", "monthly", "annual"]).default("monthly"),
  dueMonth: z.number().int().min(1).max(12).nullable().optional(),
  accountId: z.string().min(1).default("acc-checking"),
  counterpartyAccountId: z.string().min(1).nullable().optional(),
  obligationTypeId: z.string().min(1).optional(),
  maxGraceDays: z.number().int().min(0).max(30).default(0),
  linkedAccountId: z.string().min(1).nullable().optional(),
  cardId: z.string().min(1).nullable().optional(),
  cardAccount: CardAccountInlineSchema.optional(),
  validFrom: CivilDateSchema.optional(),
  isActive: z.boolean().default(true),
});

export type CreateTemplateInput = z.infer<typeof CreateTemplateInputSchema>;

export const UpdateTemplateInputSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  type: z.enum(["RealExpense", "Transfer"]).optional(),
  category: CategoryNameSchema.optional(),
  expectedCents: CentsSchema.nonnegative().optional(),
  assignedCycle: z.enum(["Q15", "Q30"]).optional(),
  dueDay: z.number().int().min(1).max(31).optional(),
  cadence: z.enum(["semi_monthly", "monthly", "annual"]).optional(),
  dueMonth: z.number().int().min(1).max(12).nullable().optional(),
  accountId: z.string().min(1).optional(),
  counterpartyAccountId: z.string().min(1).nullable().optional(),
  obligationTypeId: z.string().min(1).optional(),
  maxGraceDays: z.number().int().min(0).max(30).optional(),
  linkedAccountId: z.string().min(1).nullable().optional(),
  cardId: z.string().min(1).nullable().optional(),
  cardAccount: UpdateAccountInputSchema.extend({
    type: z.enum(["CreditCard", "Checking"]).optional(),
  }).optional(),
  isActive: z.boolean().optional(),
});

export type UpdateTemplateInput = z.infer<typeof UpdateTemplateInputSchema>;

export const ChangeTemplateTypeInputSchema = z.object({
  obligationTypeId: z.string().min(1),
  cardId: z.string().min(1).nullable().optional(),
  counterpartyAccountId: z.string().min(1).nullable().optional(),
  accountId: z.string().min(1).optional(),
});

export type ChangeTemplateTypeInput = z.infer<typeof ChangeTemplateTypeInputSchema>;

const Last4Schema = z.string().regex(/^\d{4}$/, "last4 must be 4 digits");
const DayOfMonthSchema = z.number().int().min(1).max(31);

const CardDetailsSchema = z.object({
  description: z.string().trim().max(120).default(""),
  bank: z.string().trim().min(1).max(80),
  network: z.string().max(40).nullable().optional(),
  last4: Last4Schema,
  holderName: z.string().max(80).nullable().optional(),
  expiryMonth: z.number().int().min(1).max(12).nullable().optional(),
  expiryYear: z.number().int().min(2000).max(2100).nullable().optional(),
});

export const CreateCardInputSchema = z.discriminatedUnion("kind", [
  CardDetailsSchema.extend({
    kind: z.literal("credit"),
    closingDay: DayOfMonthSchema.nullable().optional(),
    dueDay: DayOfMonthSchema.nullable().optional(),
    monthlyInterestBps: z.number().int().min(0).max(5000).nullable().optional(),
    openingDebtCents: CentsSchema.nonnegative().default(0),
    creditLimitCents: CentsSchema.nonnegative().nullable().optional(),
  }),
  CardDetailsSchema.extend({
    kind: z.literal("debit"),
    accountId: z.string().min(1),
  }),
]);

export type CreateCardInput = z.infer<typeof CreateCardInputSchema>;

export const UpdateCardInputSchema = CardDetailsSchema.partial().extend({
  description: z.string().trim().max(120).optional(),
  creditLimitCents: CentsSchema.nonnegative().nullable().optional(),
  closingDay: DayOfMonthSchema.nullable().optional(),
  dueDay: DayOfMonthSchema.nullable().optional(),
  monthlyInterestBps: z.number().int().min(0).max(5000).nullable().optional(),
  isActive: z.boolean().optional(),
});

export type UpdateCardInput = z.infer<typeof UpdateCardInputSchema>;

export const CreateSubscriptionInputSchema = z.object({
  name: z.string().trim().min(1).max(100),
  category: CategoryNameSchema.default("Subscriptions"),
  expectedCents: CentsSchema.positive(),
  cadence: z.enum(["semi_monthly", "monthly", "annual"]).default("monthly"),
  dueMonth: z.number().int().min(1).max(12).nullable().optional(),
  assignedCycle: z.enum(["Q15", "Q30"]),
  dueDay: DayOfMonthSchema,
  cardId: z.string().min(1).nullable().optional(),
  accountId: z.string().min(1).default("acc-checking"),
  maxGraceDays: z.number().int().min(0).max(30).default(0),
  validFrom: CivilDateSchema.optional(),
});

export type CreateSubscriptionInput = z.infer<typeof CreateSubscriptionInputSchema>;

export const UpdateSubscriptionInputSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  category: CategoryNameSchema.optional(),
  expectedCents: CentsSchema.positive().optional(),
  cadence: z.enum(["semi_monthly", "monthly", "annual"]).optional(),
  dueMonth: z.number().int().min(1).max(12).nullable().optional(),
  assignedCycle: z.enum(["Q15", "Q30"]).optional(),
  dueDay: DayOfMonthSchema.optional(),
  cardId: z.string().min(1).nullable().optional(),
  accountId: z.string().min(1).optional(),
  maxGraceDays: z.number().int().min(0).max(30).optional(),
  isActive: z.boolean().optional(),
});

export type UpdateSubscriptionInput = z.infer<typeof UpdateSubscriptionInputSchema>;

export const OfxCommitItemSchema = z.object({
  fitId: z.string().min(1).max(128),
  postedOn: CivilDateSchema,
  amountCents: CentsSchema.refine((v) => v !== 0, "amountCents must be non-zero"),
  type: z.enum(["Income", "RealExpense", "Transfer"]),
  category: CategoryNameSchema,
  description: z.string().min(1).max(240),
  counterpartyAccountId: z.string().min(1).nullable().optional(),
  decision: z.enum(["import", "skip", "replace", "keep_distinct"]),
  replaceTransactionId: z.string().min(1).nullable().optional(),
});

export const OfxCommitRequestSchema = z.object({
  accountId: z.string().min(1).default("acc-checking"),
  items: z.array(OfxCommitItemSchema).min(1).max(500),
});

export type OfxCommitRequest = z.infer<typeof OfxCommitRequestSchema>;

export const AiProviderSchema = z.enum(["ollama", "gemini", "custom"]);

export type AiProvider = z.infer<typeof AiProviderSchema>;

export const AiConfigUpdateSchema = z.object({
  provider: AiProviderSchema.optional(),
  baseUrl: z.string().url().optional(),
  model: z.string().min(1).max(120).optional(),
  apiKey: z.string().max(256).optional(),
  redactPii: z.boolean().optional(),
});

export type AiConfigUpdate = z.infer<typeof AiConfigUpdateSchema>;

export const DatabaseWipeSchema = z.object({ confirm: z.literal("DELETE") });

export const LedgerCommitActionSchema = z.object({
  operationId: z.string().min(1),
  expectedHead: z.string().length(64),
});

export const AiChatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(4000),
  images: z.array(z.string().startsWith("data:image/").max(14_000_000)).max(3).optional(),
  hadImages: z.boolean().optional(),
});

export const AiChatRequestSchema = z.object({
  messages: z.array(AiChatMessageSchema).min(1).max(30),
  locale: z.enum(LOCALES).default("en"),
});

export type AiChatRequest = z.infer<typeof AiChatRequestSchema>;

export const NotificationIdSchema = z.string().min(1).max(200);

export const NotificationActionInputSchema = z.object({
  expectedRevision: z.number().int().min(0).optional(),
});

export const SettingUpdateSchema = z.object({
  key: z.string().min(1).max(80),
  value: z.unknown().optional(),
});

export const CreateCategoryInputSchema = z.object({ name: CategoryNameSchema });

export const UpdateCategoryInputSchema = z.object({
  name: CategoryNameSchema.optional(),
  isActive: z.boolean().optional(),
});

export const SetTransactionCategoryInputSchema = z.object({
  transactionId: z.string().min(1),
  category: CategoryNameSchema,
});

export const SetCategoryBodySchema = SetTransactionCategoryInputSchema.pick({ category: true });

export const CreateBankInputSchema = z.object({ name: BankNameSchema });

export const DeleteBankInputSchema = z.object({
  migrateToBankId: z.string().min(1).optional(),
});

export const UpdateBankInputSchema = z.object({
  name: BankNameSchema.optional(),
  isActive: z.boolean().optional(),
});
