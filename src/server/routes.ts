import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { ZodError } from "zod";
import {
  type CivilDate,
  type PayCycleId,
  formatCivilDate,
  getPayCycleForDate,
} from "../core/calendar";
import { parseOfx } from "../core/ofx";
import {
  AiChatRequestSchema,
  AiConfigUpdateSchema,
  CivilDateSchema,
  CreateAccountInputSchema,
  CreateObligationTypeInputSchema,
  CreateProposalInputSchema,
  CreateRuleCarryoverInputSchema,
  CreateTemplateInputSchema,
  CreateTransactionInputSchema,
  MobileCaptureInputSchema,
  OfxCommitRequestSchema,
  PayCycleIdSchema,
  PayObligationInputSchema,
  QueryTransactionsFilterSchema,
  ReconcileCreditCardInputSchema,
  UpdateAccountInputSchema,
  UpdateRuleCarryoverInputSchema,
  UpdateTemplateInputSchema,
} from "../core/schemas";
import { type AgathaDbHandle, runIntegrityCheck } from "../db/client";
import {
  accounts,
  carryoverRules,
  cycleObligations,
  obligationTypes,
  recurringTemplates,
  transactions,
} from "../db/schema";
import { AiChatService } from "../services/ai-chat-service";
import { AuditService } from "../services/audit-service";
import type { LedgerService } from "../services/ledger-service";
import { ProposalError, type ProposalService } from "../services/proposal-service";
import {
  type QueryProjectionService,
  enforcePayloadBudget,
} from "../services/query-projection-service";
import { type AutoBackupScheduler, createAtomicBackup } from "../storage/backup";
import type { ReceiptStore } from "../storage/receipts";
import { createAuthGuard } from "./auth-guard";

export interface AgathaAppDeps {
  handle: AgathaDbHandle;
  ledgerService: LedgerService;
  queryService: QueryProjectionService;
  proposalService: ProposalService;
  receiptStore: ReceiptStore;
  auditService?: AuditService;
  aiChatService?: AiChatService;
  autoBackup?: AutoBackupScheduler;
  dataDir: string;
  backupDir: string;
  captureToken?: string;
  redactAiPii?: boolean;
  staticDistDir?: string;
}

export function createAgathaApp(deps: AgathaAppDeps): Hono {
  const app = new Hono();
  const redactPii = deps.redactAiPii ?? process.env.AGATHA_AI_REDACT_PII !== "false";
  const auditService = deps.auditService ?? new AuditService(deps.handle, deps.ledgerService);
  const aiChat =
    deps.aiChatService ??
    new AiChatService(deps.queryService, deps.proposalService, { redactPii }, fetch, auditService);

  app.onError((err, c) => {
    const action = `${c.req.method} ${c.req.path}`;
    const recordErr = (errorCode: string, errorMessage: string) => {
      auditService.record({
        actor: "system:http",
        action,
        outcome: "error",
        entityType: "http_request",
        errorCode,
        errorMessage,
      });
    };
    if (err instanceof ZodError) {
      recordErr("VALIDATION_ERROR", err.message);
      return c.json({ error: "VALIDATION_ERROR", details: err.flatten() }, 400);
    }
    if (err instanceof ProposalError) {
      recordErr(err.code, err.message);
      const statusMap = {
        NOT_FOUND: 404,
        IDEMPOTENCY_CONFLICT: 409,
        ALREADY_DECIDED: 409,
        STALE_REVISION: 409,
      } as const;
      return c.json(
        { error: err.code, message: err.message, details: err.details },
        statusMap[err.code],
      );
    }
    if (err.message === "OBLIGATION_ALREADY_PAID") {
      recordErr("OBLIGATION_ALREADY_PAID", err.message);
      return c.json(
        { error: "OBLIGATION_ALREADY_PAID", message: "Obligation has already been paid" },
        409,
      );
    }
    if (err.message === "RECEIPT_TOO_LARGE") {
      recordErr("PAYLOAD_TOO_LARGE", err.message);
      return c.json({ error: "PAYLOAD_TOO_LARGE", message: "Receipt exceeds 10 MB limit" }, 413);
    }
    if (err.message === "UNSUPPORTED_MEDIA_TYPE") {
      recordErr("UNSUPPORTED_MEDIA_TYPE", err.message);
      return c.json(
        {
          error: "UNSUPPORTED_MEDIA_TYPE",
          message: "Accepted receipt formats: JPEG, PNG, WebP, or PDF",
        },
        415,
      );
    }
    recordErr("INTERNAL_ERROR", err.message);
    return c.json({ error: "INTERNAL_ERROR", message: err.message }, 500);
  });

  app.use("/api/*", createAuthGuard({ captureToken: deps.captureToken }));

  app.get("/api/health", (c) => {
    const integrity = runIntegrityCheck(deps.handle.sqlite);
    const receipts = deps.receiptStore.verifyReceiptsOnDisk();
    return c.json({
      ok: integrity.ok && receipts.missingIds.length === 0,
      sqliteIntegrity: integrity.result,
      receiptsTotal: receipts.total,
      missingReceiptIds: receipts.missingIds,
      ledgerRevision: deps.ledgerService.getLedgerRevision(),
      autoBackup: deps.autoBackup?.getStatus() ?? null,
    });
  });

  app.get("/api/dashboard", (c) => {
    const todayParam = c.req.query("today");
    const cycleParam = c.req.query("payCycleId");
    const today = (
      todayParam ? CivilDateSchema.parse(todayParam) : formatCivilDate(new Date())
    ) as CivilDate;
    const payCycleId = (
      cycleParam ? PayCycleIdSchema.parse(cycleParam) : getPayCycleForDate(today)
    ) as PayCycleId;

    const cycle = deps.queryService.getCycleSummary({ payCycleId, today, redactPii: false });
    const projection = deps.queryService.getProjection({
      startCycleId: payCycleId,
      cyclesCount: 6,
      today,
    });
    return c.json({
      ...cycle,
      forecast: projection.rows,
      autoBackup: deps.autoBackup?.getStatus() ?? null,
    });
  });

  app.get("/api/cycles/:id", (c) => {
    const payCycleId = PayCycleIdSchema.parse(c.req.param("id")) as PayCycleId;
    const todayParam = c.req.query("today");
    const today = (
      todayParam ? CivilDateSchema.parse(todayParam) : formatCivilDate(new Date())
    ) as CivilDate;
    return c.json(deps.queryService.getCycleSummary({ payCycleId, today, redactPii: false }));
  });

  // Accounts & Cards CRUD
  app.get("/api/accounts", (c) => {
    const balances = deps.ledgerService.getAccountBalances();
    const rows = deps.handle.db.select().from(accounts).all();
    return c.json({
      items: rows.map((row) => ({
        ...row,
        balanceCents: balances[row.id] ?? row.openingBalanceCents,
      })),
    });
  });

  app.post("/api/accounts", async (c) => {
    const body = CreateAccountInputSchema.parse(await c.req.json());
    const id = `acc-${crypto.randomUUID().slice(0, 8)}`;
    const record = {
      id,
      name: body.name,
      type: body.type,
      openingBalanceCents: body.openingBalanceCents,
      provider: body.provider ?? null,
      bank: body.bank ?? null,
      last4: body.last4 ?? null,
      dueDay: body.dueDay ?? null,
      closingDay: body.closingDay ?? null,
      monthlyInterestBps: body.monthlyInterestBps ?? null,
      createdAt: new Date().toISOString(),
    };
    deps.handle.db.insert(accounts).values(record).run();
    return c.json({ ...record, balanceCents: record.openingBalanceCents }, 201);
  });

  app.patch("/api/accounts/:id", async (c) => {
    const id = c.req.param("id");
    const body = UpdateAccountInputSchema.parse(await c.req.json());
    const existing = deps.handle.db.select().from(accounts).where(eq(accounts.id, id)).get();
    if (!existing) {
      return c.json({ error: "NOT_FOUND", message: `Account ${id} not found` }, 404);
    }
    deps.handle.db
      .update(accounts)
      .set({
        name: body.name ?? existing.name,
        provider: body.provider !== undefined ? body.provider : existing.provider,
        bank: body.bank !== undefined ? body.bank : existing.bank,
        last4: body.last4 !== undefined ? body.last4 : existing.last4,
        dueDay: body.dueDay !== undefined ? body.dueDay : existing.dueDay,
        closingDay: body.closingDay !== undefined ? body.closingDay : existing.closingDay,
        monthlyInterestBps:
          body.monthlyInterestBps !== undefined
            ? body.monthlyInterestBps
            : existing.monthlyInterestBps,
      })
      .where(eq(accounts.id, id))
      .run();
    const updated = deps.handle.db.select().from(accounts).where(eq(accounts.id, id)).get();
    return c.json(updated);
  });

  app.post("/api/obligations/:id/pay", async (c) => {
    const obligationId = c.req.param("id");
    const body = PayObligationInputSchema.parse(await c.req.json());
    const result = deps.ledgerService.payObligation(obligationId, body, "user:ui");
    return c.json(result, 200);
  });

  app.post("/api/obligations/:id/dismiss-tentative", (c) => {
    const obligationId = c.req.param("id");
    const existing = deps.handle.db
      .select()
      .from(cycleObligations)
      .where(eq(cycleObligations.id, obligationId))
      .get();
    if (!existing) {
      return c.json({ error: "NOT_FOUND", message: `Obligation ${obligationId} not found` }, 404);
    }
    deps.handle.db
      .update(cycleObligations)
      .set({ tentativeDismissed: true })
      .where(eq(cycleObligations.id, obligationId))
      .run();
    auditService.record({
      actor: "user:ui",
      action: "obligation:dismiss_tentative",
      outcome: "ok",
      entityType: "obligation",
      entityId: obligationId,
    });
    return c.json({ id: obligationId, tentativeDismissed: true }, 200);
  });

  app.get("/api/tentative-movements", (c) => {
    const todayParam = c.req.query("today");
    const today = (
      todayParam ? CivilDateSchema.parse(todayParam) : formatCivilDate(new Date())
    ) as CivilDate;
    const virtualObligations = deps.queryService.getPendingTentativeMovements(today, 25);
    const proposals = deps.proposalService.listProposals("pending");
    return c.json({
      today,
      virtualObligations,
      proposals,
      totalCount: virtualObligations.length + proposals.length,
    });
  });

  // Extensible Obligation Types CRUD
  app.get("/api/obligation-types", (c) => {
    const items = deps.handle.db.select().from(obligationTypes).all();
    return c.json({ items });
  });

  app.post("/api/obligation-types", async (c) => {
    const body = CreateObligationTypeInputSchema.parse(await c.req.json());
    const normalizedSlug = (body.slug ?? body.name)
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (!normalizedSlug) {
      return c.json({ error: "VALIDATION_ERROR", message: "Invalid obligation type slug" }, 400);
    }
    const existing = deps.handle.db
      .select()
      .from(obligationTypes)
      .where(eq(obligationTypes.slug, normalizedSlug))
      .get();
    if (existing) {
      return c.json(
        { error: "DUPLICATE_SLUG", message: `Obligation type '${normalizedSlug}' already exists` },
        409,
      );
    }
    const item = {
      id: `type-${crypto.randomUUID().slice(0, 8)}`,
      slug: normalizedSlug,
      name: body.name,
      handlerKind: "standard",
      isSystem: false,
      createdAt: new Date().toISOString(),
    };
    deps.handle.db.insert(obligationTypes).values(item).run();
    auditService.record({
      actor: "user:ui",
      action: "obligation_type:create",
      outcome: "ok",
      entityType: "obligation_type",
      entityId: item.id,
      details: { name: item.name, slug: item.slug },
    });
    return c.json({ item }, 201);
  });

  app.delete("/api/obligation-types/:id", (c) => {
    const id = c.req.param("id");
    const existing = deps.handle.db
      .select()
      .from(obligationTypes)
      .where(eq(obligationTypes.id, id))
      .get();
    if (!existing) {
      return c.json({ error: "NOT_FOUND", message: `Obligation type ${id} not found` }, 404);
    }
    if (existing.isSystem) {
      return c.json(
        { error: "FORBIDDEN", message: "System obligation types cannot be deleted" },
        403,
      );
    }
    const referencing = deps.handle.db
      .select()
      .from(recurringTemplates)
      .where(eq(recurringTemplates.obligationTypeId, id))
      .get();
    if (referencing) {
      return c.json(
        { error: "CONFLICT", message: "Obligation type is referenced by existing obligations" },
        409,
      );
    }
    deps.handle.db.delete(obligationTypes).where(eq(obligationTypes.id, id)).run();
    return c.json({ deleted: true, id }, 200);
  });

  // Recurring Obligations (Templates) CRUD
  app.get("/api/templates", (c) => {
    const rows = deps.handle.db.select().from(recurringTemplates).all();
    return c.json({ items: rows });
  });

  app.post("/api/templates", async (c) => {
    const body = CreateTemplateInputSchema.parse(await c.req.json());
    const obligationTypeId = body.obligationTypeId ?? "type-services";
    const obType = deps.handle.db
      .select()
      .from(obligationTypes)
      .where(eq(obligationTypes.id, obligationTypeId))
      .get();
    if (!obType) {
      return c.json(
        { error: "NOT_FOUND", message: `Obligation type ${obligationTypeId} not found` },
        404,
      );
    }

    const tx = deps.handle.sqlite.transaction(() => {
      let resolvedType = body.type;
      let resolvedAccountId = body.accountId;
      let resolvedCounterpartyId =
        body.type === "Transfer" ? (body.counterpartyAccountId ?? null) : null;
      let createdAccount: typeof accounts.$inferSelect | null = null;

      if (obType.handlerKind === "card") {
        if (body.linkedAccountId) {
          const linked = deps.handle.db
            .select()
            .from(accounts)
            .where(eq(accounts.id, body.linkedAccountId))
            .get();
          if (!linked) {
            throw new Error(`LINKED_ACCOUNT_NOT_FOUND:${body.linkedAccountId}`);
          }
          if (linked.type === "CreditCard") {
            resolvedType = "Transfer";
            resolvedAccountId = body.accountId || "acc-checking";
            resolvedCounterpartyId = linked.id;
          } else {
            resolvedType = "RealExpense";
            resolvedAccountId = linked.id;
            resolvedCounterpartyId = null;
          }
        } else if (body.cardAccount) {
          if (body.cardAccount.type === "CreditCard") {
            const accId = `acc-${crypto.randomUUID().slice(0, 8)}`;
            const accRecord = {
              id: accId,
              name: body.cardAccount.name,
              type: "CreditCard",
              openingBalanceCents: body.cardAccount.openingBalanceCents,
              provider: body.cardAccount.provider ?? null,
              bank: body.cardAccount.bank ?? null,
              last4: body.cardAccount.last4 ?? null,
              dueDay: body.cardAccount.dueDay ?? body.dueDay,
              closingDay: body.cardAccount.closingDay ?? null,
              monthlyInterestBps: body.cardAccount.monthlyInterestBps ?? null,
              createdAt: new Date().toISOString(),
            };
            deps.handle.db.insert(accounts).values(accRecord).run();
            createdAccount = accRecord;
            resolvedType = "Transfer";
            resolvedAccountId = body.accountId || "acc-checking";
            resolvedCounterpartyId = accId;
          } else {
            resolvedType = "RealExpense";
            resolvedAccountId = body.accountId || "acc-checking";
            resolvedCounterpartyId = null;
          }
        }
      }

      const record = {
        id: `tpl-${crypto.randomUUID().slice(0, 8)}`,
        name: body.name,
        type: resolvedType,
        category: body.category,
        expectedCents: body.expectedCents,
        assignedCycle: body.assignedCycle,
        dueDay: body.dueDay,
        cadence: body.cadence,
        dueMonth: body.cadence === "annual" ? (body.dueMonth ?? 1) : null,
        accountId: resolvedAccountId,
        counterpartyAccountId: resolvedCounterpartyId,
        obligationTypeId,
        maxGraceDays: body.maxGraceDays,
        validFrom: body.validFrom ?? formatCivilDate(new Date()),
        validTo: null,
        isActive: body.isActive,
      };
      deps.handle.db.insert(recurringTemplates).values(record).run();
      return { record, createdAccount };
    });

    try {
      const { record, createdAccount } = tx.immediate();
      auditService.record({
        actor: "user:ui",
        action: "template:create",
        outcome: "ok",
        entityType: "template",
        entityId: record.id,
        details: {
          name: record.name,
          expectedCents: record.expectedCents,
          obligationTypeId: record.obligationTypeId,
          createdAccountId: createdAccount?.id ?? null,
        },
      });
      return c.json(createdAccount ? { ...record, linkedAccount: createdAccount } : record, 201);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("LINKED_ACCOUNT_NOT_FOUND:")) {
        return c.json({ error: "NOT_FOUND", message: err.message }, 404);
      }
      throw err;
    }
  });

  app.patch("/api/templates/:id", async (c) => {
    const id = c.req.param("id");
    const body = UpdateTemplateInputSchema.parse(await c.req.json());
    const existing = deps.handle.db
      .select()
      .from(recurringTemplates)
      .where(eq(recurringTemplates.id, id))
      .get();
    if (!existing) {
      return c.json({ error: "NOT_FOUND", message: `Template ${id} not found` }, 404);
    }

    const nextTypeId = body.obligationTypeId ?? existing.obligationTypeId ?? "type-services";
    const obType = deps.handle.db
      .select()
      .from(obligationTypes)
      .where(eq(obligationTypes.id, nextTypeId))
      .get();
    if (!obType) {
      return c.json(
        { error: "NOT_FOUND", message: `Obligation type ${nextTypeId} not found` },
        404,
      );
    }

    const tx = deps.handle.sqlite.transaction(() => {
      let resolvedType = body.type ?? existing.type;
      let resolvedAccountId = body.accountId ?? existing.accountId;
      let resolvedCounterpartyId =
        body.counterpartyAccountId !== undefined
          ? body.counterpartyAccountId
          : existing.counterpartyAccountId;

      if (obType.handlerKind === "card") {
        const targetAccId = body.linkedAccountId ?? resolvedCounterpartyId;
        if (body.linkedAccountId) {
          const linked = deps.handle.db
            .select()
            .from(accounts)
            .where(eq(accounts.id, body.linkedAccountId))
            .get();
          if (!linked) {
            throw new Error(`LINKED_ACCOUNT_NOT_FOUND:${body.linkedAccountId}`);
          }
          if (linked.type === "CreditCard") {
            resolvedType = "Transfer";
            resolvedCounterpartyId = linked.id;
          } else {
            resolvedType = "RealExpense";
            resolvedAccountId = linked.id;
            resolvedCounterpartyId = null;
          }
        }
        if (body.cardAccount && targetAccId) {
          const accExisting = deps.handle.db
            .select()
            .from(accounts)
            .where(eq(accounts.id, targetAccId))
            .get();
          if (accExisting) {
            deps.handle.db
              .update(accounts)
              .set({
                name: body.cardAccount.name ?? accExisting.name,
                provider:
                  body.cardAccount.provider !== undefined
                    ? body.cardAccount.provider
                    : accExisting.provider,
                bank:
                  body.cardAccount.bank !== undefined ? body.cardAccount.bank : accExisting.bank,
                last4:
                  body.cardAccount.last4 !== undefined ? body.cardAccount.last4 : accExisting.last4,
                dueDay:
                  body.cardAccount.dueDay !== undefined
                    ? body.cardAccount.dueDay
                    : accExisting.dueDay,
                closingDay:
                  body.cardAccount.closingDay !== undefined
                    ? body.cardAccount.closingDay
                    : accExisting.closingDay,
                monthlyInterestBps:
                  body.cardAccount.monthlyInterestBps !== undefined
                    ? body.cardAccount.monthlyInterestBps
                    : accExisting.monthlyInterestBps,
              })
              .where(eq(accounts.id, targetAccId))
              .run();
          }
        }
      }

      deps.handle.db
        .update(recurringTemplates)
        .set({
          name: body.name ?? existing.name,
          type: resolvedType,
          category: body.category ?? existing.category,
          expectedCents: body.expectedCents ?? existing.expectedCents,
          assignedCycle: body.assignedCycle ?? existing.assignedCycle,
          dueDay: body.dueDay ?? existing.dueDay,
          cadence: body.cadence ?? existing.cadence,
          dueMonth: body.dueMonth !== undefined ? body.dueMonth : existing.dueMonth,
          accountId: resolvedAccountId,
          counterpartyAccountId: resolvedCounterpartyId,
          obligationTypeId: nextTypeId,
          maxGraceDays: body.maxGraceDays ?? existing.maxGraceDays,
          isActive: body.isActive ?? existing.isActive,
        })
        .where(eq(recurringTemplates.id, id))
        .run();

      return deps.handle.db
        .select()
        .from(recurringTemplates)
        .where(eq(recurringTemplates.id, id))
        .get();
    });

    try {
      const updated = tx.immediate();
      auditService.record({
        actor: "user:ui",
        action: "template:update",
        outcome: "ok",
        entityType: "template",
        entityId: id,
        details: body,
      });
      return c.json(updated);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("LINKED_ACCOUNT_NOT_FOUND:")) {
        return c.json({ error: "NOT_FOUND", message: err.message }, 404);
      }
      throw err;
    }
  });

  // Dedicated Rules API (Carryover Quarantine Rules)
  app.get("/api/rules", (c) => {
    const items = deps.handle.db.select().from(carryoverRules).all();
    return c.json({ carryoverRules: items });
  });

  app.post("/api/rules/carryover", async (c) => {
    const body = CreateRuleCarryoverInputSchema.parse(await c.req.json());
    const item = {
      id: `rule-${crypto.randomUUID().slice(0, 8)}`,
      ...body,
    };
    deps.handle.db.insert(carryoverRules).values(item).run();
    auditService.record({
      actor: "user:ui",
      action: "rule:create",
      outcome: "ok",
      entityType: "rule",
      entityId: item.id,
      details: item,
    });
    return c.json({ item }, 201);
  });

  app.patch("/api/rules/carryover/:id", async (c) => {
    const id = c.req.param("id");
    const body = UpdateRuleCarryoverInputSchema.parse(await c.req.json());
    const existing = deps.handle.db
      .select()
      .from(carryoverRules)
      .where(eq(carryoverRules.id, id))
      .get();
    if (!existing) {
      return c.json({ error: "NOT_FOUND", message: `Carryover rule ${id} not found` }, 404);
    }
    deps.handle.db
      .update(carryoverRules)
      .set({
        name: body.name ?? existing.name,
        targetMonth: body.targetMonth ?? existing.targetMonth,
        targetHalf: body.targetHalf ?? existing.targetHalf,
        expectedCurrentCycleNetCents:
          body.expectedCurrentCycleNetCents ?? existing.expectedCurrentCycleNetCents,
        expectedNextCycleReserveCents:
          body.expectedNextCycleReserveCents ?? existing.expectedNextCycleReserveCents,
        releaseDay: body.releaseDay ?? existing.releaseDay,
        isActive: body.isActive ?? existing.isActive,
      })
      .where(eq(carryoverRules.id, id))
      .run();
    const item = deps.handle.db
      .select()
      .from(carryoverRules)
      .where(eq(carryoverRules.id, id))
      .get();
    return c.json({ item }, 200);
  });

  app.delete("/api/rules/carryover/:id", (c) => {
    const id = c.req.param("id");
    const existing = deps.handle.db
      .select()
      .from(carryoverRules)
      .where(eq(carryoverRules.id, id))
      .get();
    if (!existing) {
      return c.json({ error: "NOT_FOUND", message: `Carryover rule ${id} not found` }, 404);
    }
    deps.handle.db.delete(carryoverRules).where(eq(carryoverRules.id, id)).run();
    auditService.record({
      actor: "user:ui",
      action: "rule:delete",
      outcome: "ok",
      entityType: "rule",
      entityId: id,
    });
    return c.json({ deleted: true, id }, 200);
  });

  app.delete("/api/templates/:id", (c) => {
    const id = c.req.param("id");
    const existing = deps.handle.db
      .select()
      .from(recurringTemplates)
      .where(eq(recurringTemplates.id, id))
      .get();
    if (!existing) {
      return c.json({ error: "NOT_FOUND", message: `Template ${id} not found` }, 404);
    }
    deps.handle.db
      .update(recurringTemplates)
      .set({ isActive: false, validTo: formatCivilDate(new Date()) })
      .where(eq(recurringTemplates.id, id))
      .run();
    return c.json({ id, isActive: false });
  });

  app.get("/api/transactions", (c) => {
    const filter = QueryTransactionsFilterSchema.parse({
      payCycleId: c.req.query("payCycleId") || undefined,
      accountId: c.req.query("accountId") || undefined,
      type: c.req.query("type") || undefined,
      limit: c.req.query("limit") ? Number(c.req.query("limit")) : undefined,
      offset: c.req.query("offset") ? Number(c.req.query("offset")) : undefined,
    });
    return c.json(deps.queryService.queryTransactions(filter));
  });

  app.post("/api/transactions", async (c) => {
    const body = CreateTransactionInputSchema.parse(await c.req.json());
    const res = deps.ledgerService.commitTransaction(body, "user:ui");
    return c.json(res, 201);
  });

  // Bank Statement OFX Importer (Preview with Duplicate Detection + Commit)
  app.post("/api/import/ofx/preview", async (c) => {
    const contentType = c.req.header("content-type") ?? "";
    let rawContent = "";
    let accountId = "acc-checking";

    if (contentType.includes("multipart/form-data")) {
      const form = await c.req.formData();
      const file = form.get("file");
      const accField = form.get("accountId");
      if (typeof accField === "string" && accField.trim().length > 0) {
        accountId = accField.trim();
      }
      if (!(file instanceof File)) {
        return c.json(
          { error: "VALIDATION_ERROR", message: "Expected multipart field 'file'" },
          400,
        );
      }
      rawContent = await file.text();
    } else {
      const body = (await c.req.json()) as { content?: string; accountId?: string };
      rawContent = body.content ?? "";
      if (typeof body.accountId === "string" && body.accountId.trim().length > 0) {
        accountId = body.accountId.trim();
      }
    }

    let parsed: ReturnType<typeof parseOfx>;
    try {
      parsed = parseOfx(rawContent);
    } catch (err) {
      return c.json(
        {
          error: "INVALID_OFX",
          message: err instanceof Error ? err.message : "Invalid OFX file",
        },
        400,
      );
    }

    const accountRows = deps.handle.db.select().from(accounts).all();
    const creditCardId = accountRows.find((a) => a.type === "CreditCard")?.id ?? null;
    const savingsId = accountRows.find((a) => a.type === "Savings")?.id ?? null;

    const existingTxs = deps.handle.db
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

      const defaultDecision: "import" | "skip" = duplicateStatus === "new" ? "import" : "skip";
      const matchedTx = exactMatch ?? fuzzyMatches[0] ?? null;

      let suggestedCounterpartyAccountId: string | null = null;
      if (tx.suggestedType === "Transfer") {
        suggestedCounterpartyAccountId =
          tx.suggestedCounterpartyType === "CreditCard" ? creditCardId : savingsId;
      }

      return {
        ...tx,
        suggestedCounterpartyAccountId,
        duplicateStatus,
        defaultDecision,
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

    return c.json({
      accountId,
      bankId: parsed.bankId,
      bankAccountId: parsed.bankAccountId,
      currency: parsed.currency,
      ledgerBalanceCents: parsed.ledgerBalanceCents,
      items,
    });
  });

  app.post("/api/import/ofx/commit", async (c) => {
    const body = OfxCommitRequestSchema.parse(await c.req.json());
    let importedCount = 0;
    let replacedCount = 0;
    let skippedCount = 0;
    const createdTransactionIds: string[] = [];

    for (const item of body.items) {
      if (item.decision === "skip") {
        skippedCount++;
        continue;
      }

      if (item.decision === "replace" && item.replaceTransactionId) {
        const oldTx = deps.handle.db
          .select()
          .from(transactions)
          .where(eq(transactions.id, item.replaceTransactionId))
          .get();
        if (oldTx) {
          // Append-only reversal of the replaced transaction (or both legs if Transfer)
          if (oldTx.transferGroupId) {
            const legs = deps.handle.db
              .select()
              .from(transactions)
              .where(eq(transactions.transferGroupId, oldTx.transferGroupId))
              .all();
            for (const leg of legs) {
              deps.ledgerService.commitTransaction(
                {
                  accountId: leg.accountId,
                  type: "ReconciliationAdjustment",
                  amountCents: -leg.amountCents,
                  category: "Reconciliation",
                  description: `OFX replace reversal: ${leg.description}`,
                  occurredOn: item.postedOn,
                },
                "user:ofx_import",
              );
            }
          } else {
            deps.ledgerService.commitTransaction(
              {
                accountId: oldTx.accountId,
                type: "ReconciliationAdjustment",
                amountCents: -oldTx.amountCents,
                category: "Reconciliation",
                description: `OFX replace reversal: ${oldTx.description}`,
                occurredOn: item.postedOn,
              },
              "user:ofx_import",
            );
          }
          replacedCount++;
        }
      }

      const commitRes = deps.ledgerService.commitTransaction(
        {
          accountId: body.accountId,
          counterpartyAccountId:
            item.type === "Transfer" ? (item.counterpartyAccountId ?? undefined) : undefined,
          type: item.type,
          amountCents: Math.abs(item.amountCents),
          category: item.category,
          description: item.description,
          occurredOn: item.postedOn,
          externalFitId:
            item.decision === "keep_distinct" ? `${item.fitId}-distinct-${Date.now()}` : item.fitId,
        },
        "user:ofx_import",
      );
      createdTransactionIds.push(commitRes.transactionId);
      importedCount++;
    }

    auditService.record({
      actor: "user:ui",
      action: "import:ofx",
      outcome: "ok",
      entityType: "import",
      entityId: body.accountId,
      details: { importedCount, replacedCount, skippedCount },
    });

    return c.json({ importedCount, replacedCount, skippedCount, createdTransactionIds }, 201);
  });

  app.post("/api/receipts", async (c) => {
    const form = await c.req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return c.json({ error: "VALIDATION_ERROR", message: "Expected multipart field 'file'" }, 400);
    }
    const buffer = new Uint8Array(await file.arrayBuffer());
    const stored = await deps.receiptStore.saveReceipt({
      buffer,
      originalName: file.name,
    });
    return c.json(stored, 201);
  });

  app.get("/api/receipts/:id", (c) => {
    const found = deps.receiptStore.getReceiptFile(c.req.param("id"));
    if (!found) {
      return c.json({ error: "NOT_FOUND", message: "Receipt not found" }, 404);
    }
    return new Response(new Uint8Array(found.buffer), {
      headers: {
        "Content-Type": found.record.mimeType,
        "Content-Disposition": `inline; filename="${found.record.originalName}"`,
      },
    });
  });

  app.post("/api/reconcile", async (c) => {
    const body = ReconcileCreditCardInputSchema.parse(await c.req.json());
    const res = deps.ledgerService.reconcileCreditCard(body, "user:ui");
    return c.json(res, 201);
  });

  app.get("/api/proposals", (c) => {
    const statusParam = c.req.query("status");
    const limitParam = c.req.query("limit");
    const status =
      statusParam === "pending" || statusParam === "approved" || statusParam === "rejected"
        ? statusParam
        : undefined;
    const allItems = deps.proposalService.listProposals(status);
    const limit = limitParam ? Math.min(Math.max(Number(limitParam) || 20, 1), 50) : undefined;
    return c.json({ items: limit ? allItems.slice(0, limit) : allItems });
  });

  app.post("/api/proposals", async (c) => {
    const body = CreateProposalInputSchema.parse(await c.req.json());
    const res = deps.proposalService.createProposal(body);
    return c.json(res, res.created ? 201 : 200);
  });

  app.post("/api/proposals/:id/approve", async (c) => {
    const raw = await c.req.text();
    const parsed = raw ? (JSON.parse(raw) as { expectedRevision?: number }) : {};
    const res = deps.proposalService.approveProposal(c.req.param("id"), {
      expectedRevision: parsed.expectedRevision,
    });
    auditService.record({
      actor: "user:ui",
      action: "proposal:approve",
      outcome: "ok",
      entityType: "proposal",
      entityId: c.req.param("id"),
      details: { committedTransactionId: res.committedTransactionId },
    });
    return c.json(res, 200);
  });

  app.post("/api/proposals/:id/reject", (c) => {
    const res = deps.proposalService.rejectProposal(c.req.param("id"));
    auditService.record({
      actor: "user:ui",
      action: "proposal:reject",
      outcome: "ok",
      entityType: "proposal",
      entityId: c.req.param("id"),
    });
    return c.json(res, 200);
  });

  app.post("/api/capture", async (c) => {
    const body = MobileCaptureInputSchema.parse(await c.req.json());
    const occurredOn = (body.occurredOn ?? formatCivilDate(new Date())) as CivilDate;
    const idempotencyKey = body.idempotencyKey ?? `cap-${crypto.randomUUID()}`;
    const res = deps.proposalService.createProposal({
      idempotencyKey,
      source: "mobile_capture",
      modelId: "ios-shortcut",
      summary: `${body.description} ($${(body.amountCents / 100).toFixed(2)})`,
      payload: {
        action: "create_transaction",
        data: {
          accountId: body.accountId,
          type: "RealExpense",
          amountCents: body.amountCents,
          category: body.category,
          description: body.description,
          occurredOn,
          receiptId: body.receiptId,
        },
      },
    });
    return c.json(res, res.created ? 201 : 200);
  });

  // AI Chat & Connection Config
  app.get("/api/ai/config", (c) => {
    return c.json(aiChat.getPublicConfig());
  });

  app.patch("/api/ai/config", async (c) => {
    const body = AiConfigUpdateSchema.parse(await c.req.json());
    return c.json(aiChat.updateConfig(body));
  });

  app.post("/api/ai/test", async (c) => {
    const status = await aiChat.testConnection();
    return c.json(status, status.ok ? 200 : 502);
  });

  app.post("/api/ai/chat", async (c) => {
    const body = AiChatRequestSchema.parse(await c.req.json());
    const result = await aiChat.chat(body);
    return c.json(result);
  });

  // Bounded AI read endpoints
  app.get("/api/ai/read/cycle-summary", (c) => {
    const payCycleId = c.req.query("payCycleId")
      ? (PayCycleIdSchema.parse(c.req.query("payCycleId")) as PayCycleId)
      : undefined;
    const today = c.req.query("today")
      ? (CivilDateSchema.parse(c.req.query("today")) as CivilDate)
      : undefined;
    const data = deps.queryService.getCycleSummary({ payCycleId, today, redactPii, forAi: true });
    return c.json(enforcePayloadBudget(data));
  });

  app.get("/api/ai/read/projection", (c) => {
    const cyclesCount = c.req.query("cycles") ? Number(c.req.query("cycles")) : 6;
    const data = deps.queryService.getProjection({ cyclesCount });
    return c.json(enforcePayloadBudget(data));
  });

  app.get("/api/ai/read/leaks", (c) => {
    const data = deps.queryService.getLeakReport();
    return c.json(enforcePayloadBudget(data));
  });

  app.get("/api/ai/read/transactions", (c) => {
    const filter = QueryTransactionsFilterSchema.parse({
      payCycleId: c.req.query("payCycleId") || undefined,
      accountId: c.req.query("accountId") || undefined,
      type: c.req.query("type") || undefined,
      limit: c.req.query("limit") ? Math.min(Number(c.req.query("limit")), 50) : 25,
      offset: c.req.query("offset") ? Number(c.req.query("offset")) : 0,
    });
    const data = deps.queryService.queryTransactions(filter);
    return c.json(enforcePayloadBudget(data));
  });

  app.get("/api/audit", (c) => {
    const actorPrefix = c.req.query("actor") || undefined;
    const outcomeParam = c.req.query("outcome");
    const outcome = outcomeParam === "ok" || outcomeParam === "error" ? outcomeParam : undefined;
    const actionPrefix = c.req.query("action") || undefined;
    const entityType = c.req.query("entityType") || undefined;
    const traceId = c.req.query("traceId") || undefined;
    const limit = c.req.query("limit") ? Number(c.req.query("limit")) : 50;
    const offset = c.req.query("offset") ? Number(c.req.query("offset")) : 0;
    return c.json(
      auditService.query({
        actorPrefix,
        outcome,
        actionPrefix,
        entityType,
        traceId,
        limit,
        offset,
      }),
    );
  });

  app.post("/api/backup", (c) => {
    const res = createAtomicBackup({
      handle: deps.handle,
      dataDir: deps.dataDir,
      backupDir: deps.backupDir,
    });
    auditService.record({
      actor: "system:backup",
      action: "backup:create",
      outcome: "ok",
      entityType: "backup",
      details: res,
    });
    return c.json(res, 201);
  });

  // Unknown /api/* routes always return JSON 404 (never SPA index.html)
  app.all("/api/*", (c) => c.json({ error: "NOT_FOUND", message: "API route not found" }, 404));

  // Production SPA static serving
  const distDir = deps.staticDistDir ?? path.resolve(process.cwd(), "dist/web");
  app.get("*", (c) => {
    if (!fs.existsSync(distDir)) {
      return c.text("Frontend not built yet. Run `bun run build` or `bun run dev:web`.", 404);
    }
    const reqPath = c.req.path === "/" ? "/index.html" : c.req.path;
    const candidate = path.resolve(distDir, `.${reqPath}`);
    if (
      candidate.startsWith(distDir) &&
      fs.existsSync(candidate) &&
      fs.statSync(candidate).isFile()
    ) {
      return new Response(Bun.file(candidate));
    }
    const indexHtml = path.join(distDir, "index.html");
    if (fs.existsSync(indexHtml)) {
      return new Response(Bun.file(indexHtml), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }
    return c.text("Not found", 404);
  });

  return app;
}
