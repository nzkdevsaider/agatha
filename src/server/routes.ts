import fs from "node:fs";
import path from "node:path";
import { Hono } from "hono";
import { ZodError, z } from "zod";
import { toAiPayload } from "../core/ai-payload";
import {
  type CivilDate,
  type PayCycleId,
  formatCivilDate,
  getPayCycleForDate,
} from "../core/calendar";
import { DomainError, type DomainErrorKind, invalid } from "../core/errors";
import {
  AiChatRequestSchema,
  AiConfigUpdateSchema,
  AiTransactionsQuerySchema,
  ApproveProposalBodySchema,
  AttachObligationReceiptInputSchema,
  AuditQuerySchema,
  ChangeTemplateTypeInputSchema,
  CivilDateSchema,
  CreateAccountInputSchema,
  CreateBankInputSchema,
  CreateCardInputSchema,
  CreateCategoryInputSchema,
  CreateProposalRequestSchema,
  CreateRuleCarryoverInputSchema,
  CreateSubscriptionInputSchema,
  CreateTemplateInputSchema,
  CreateTransactionInputSchema,
  DatabaseWipeSchema,
  DeleteBankInputSchema,
  LedgerCommitActionSchema,
  MobileCaptureInputSchema,
  NotificationActionInputSchema,
  NotificationIdSchema,
  ObligationHistoryQuerySchema,
  OfxCommitRequestSchema,
  PayCycleIdSchema,
  PayObligationInputSchema,
  ProjectionQuerySchema,
  ProposalListQuerySchema,
  QueryTransactionsFilterSchema,
  ReconcileCreditCardInputSchema,
  SetCategoryBodySchema,
  SettingUpdateSchema,
  UpdateAccountInputSchema,
  UpdateBankInputSchema,
  UpdateCardInputSchema,
  UpdateCategoryInputSchema,
  UpdateRuleCarryoverInputSchema,
  UpdateSubscriptionInputSchema,
  UpdateTemplateInputSchema,
} from "../core/schemas";
import { type AgathaDbHandle, runIntegrityCheck } from "../db/client";
import { createNotificationService, moduleSettingDefinitions } from "../modules/registry";
import { AiChatService } from "../services/ai-chat-service";
import { AuditService } from "../services/audit-service";
import { BankService } from "../services/bank-service";
import { CatalogService } from "../services/catalog-service";
import { CategoryService } from "../services/category-service";
import { DashboardService } from "../services/dashboard-service";
import { wipeDatabase } from "../services/database-wipe";
import { ImportService } from "../services/import-service";
import { LedgerHistory } from "../services/ledger-history";
import type { LedgerService } from "../services/ledger-service";
import type { NotificationService } from "../services/notification-service";
import type { ProposalService } from "../services/proposal-service";
import type { QueryProjectionService } from "../services/query-projection-service";
import { SettingsService } from "../services/settings-service";
import {
  type AutoBackupScheduler,
  backupBeforeHistoryChange,
  createAtomicBackup,
} from "../storage/backup";
import type { ReceiptStore } from "../storage/receipts";
import { createAuthGuard } from "./auth-guard";

const HTTP_STATUS_BY_ERROR_KIND = {
  NOT_FOUND: 404,
  VALIDATION: 400,
  CONFLICT: 409,
  FORBIDDEN: 403,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
} as const satisfies Record<DomainErrorKind, number>;

const nonEmptyQuery = (query: Record<string, string>) =>
  Object.fromEntries(Object.entries(query).filter(([, value]) => value !== ""));

function parseJsonBody(raw: string): unknown {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw invalid("INVALID_JSON", "Request body is not valid JSON");
  }
}

export interface AgathaAppDeps {
  handle: AgathaDbHandle;
  ledgerService: LedgerService;
  queryService: QueryProjectionService;
  proposalService: ProposalService;
  receiptStore: ReceiptStore;
  auditService?: AuditService;
  catalogService?: CatalogService;
  categoryService?: CategoryService;
  bankService?: BankService;
  importService?: ImportService;
  aiChatService?: AiChatService;
  settingsService?: SettingsService;
  notificationService?: NotificationService;
  now?: () => Date;
  autoBackup?: AutoBackupScheduler;
  dataDir: string;
  backupDir: string;
  captureToken?: string;
  redactAiPii?: boolean;
  staticDistDir?: string;
}

export function createAgathaApp(deps: AgathaAppDeps): Hono {
  const app = new Hono();
  const now = deps.now ?? (() => new Date());
  const auditService = deps.auditService ?? new AuditService(deps.handle, deps.ledgerService);
  const forAi = <T>(data: T) =>
    toAiPayload(data, { redactPii: aiChat.getPublicConfig().redactPii });
  const settingsService =
    deps.settingsService ?? new SettingsService(deps.handle, moduleSettingDefinitions());
  const catalog =
    deps.catalogService ?? new CatalogService(deps.handle, deps.ledgerService, auditService);
  const categoryService = deps.categoryService ?? new CategoryService(deps.handle, auditService);
  const bankService = deps.bankService ?? new BankService(deps.handle, auditService);
  const dashboardService = new DashboardService(deps.queryService, settingsService);
  const notificationService =
    deps.notificationService ??
    createNotificationService(deps.handle, {
      queryService: deps.queryService,
      ledgerService: deps.ledgerService,
      proposalService: deps.proposalService,
      catalogService: catalog,
      auditService,
      settingsService,
      categoryService,
      bankService,
    });
  const aiChat =
    deps.aiChatService ??
    new AiChatService(
      {
        queryService: deps.queryService,
        ledgerService: deps.ledgerService,
        proposalService: deps.proposalService,
        catalogService: catalog,
        auditService,
        settingsService,
        notificationService,
        categoryService,
        bankService,
      },
      deps.redactAiPii === undefined ? undefined : { redactPii: deps.redactAiPii },
    );
  const importer =
    deps.importService ?? new ImportService(deps.handle, deps.ledgerService, auditService);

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
    if (err instanceof DomainError) {
      recordErr(err.code, err.message);
      return c.json(
        { error: err.code, message: err.message, details: err.details },
        HTTP_STATUS_BY_ERROR_KIND[err.kind],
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

    const facts = dashboardService.facts(today, payCycleId);
    const { layout } = dashboardService.getLayout();
    return c.json({
      ...facts,
      layout,
      metrics: dashboardService.metrics(facts),
      notificationCount: notificationService.unreadCount(),
      autoBackup: deps.autoBackup?.getStatus() ?? null,
    });
  });

  app.put("/api/dashboard/layout", async (c) =>
    c.json(dashboardService.setLayout(await c.req.json())),
  );

  app.get("/api/dashboard/layout/history", (c) => c.json(dashboardService.getHistory()));

  app.post("/api/dashboard/layout/restore", async (c) => {
    const { index } = z.object({ index: z.number().int().min(0) }).parse(await c.req.json());
    return c.json(dashboardService.restore(index));
  });

  app.post("/api/dashboard/layout/reset", (c) => c.json(dashboardService.reset()));

  app.get("/api/cycles/:id", (c) => {
    const payCycleId = PayCycleIdSchema.parse(c.req.param("id")) as PayCycleId;
    const todayParam = c.req.query("today");
    const today = (
      todayParam ? CivilDateSchema.parse(todayParam) : formatCivilDate(new Date())
    ) as CivilDate;
    return c.json(deps.queryService.getCycleSummary({ payCycleId, today, redactPii: false }));
  });

  app.get("/api/accounts", (c) => c.json({ items: catalog.listAccounts() }));

  app.post("/api/accounts", async (c) => {
    const body = CreateAccountInputSchema.parse(await c.req.json());
    return c.json(catalog.createAccount(body), 201);
  });

  app.patch("/api/accounts/:id", async (c) => {
    const body = UpdateAccountInputSchema.parse(await c.req.json());
    return c.json(catalog.updateAccount(c.req.param("id"), body));
  });

  app.post("/api/obligations/:id/pay", async (c) => {
    const obligationId = c.req.param("id");
    const body = PayObligationInputSchema.parse(await c.req.json());
    const result = deps.ledgerService.payObligation(obligationId, body, "user:ui");
    return c.json(result, 200);
  });

  app.post("/api/database/wipe", async (c) => {
    if (!c.req.header("content-type")?.startsWith("application/json")) {
      throw invalid("JSON_REQUIRED", "Send the confirmation as application/json");
    }
    DatabaseWipeSchema.parse(await c.req.json());
    wipeDatabase(deps);
    return c.json({ wiped: true }, 200);
  });

  const history = new LedgerHistory(deps.handle, (kind) => backupBeforeHistoryChange(deps, kind));

  app.get("/api/ledger/commits", (c) => c.json(history.list()));

  app.post("/api/ledger/commits/drop", async (c) => {
    const { operationId, expectedHead } = LedgerCommitActionSchema.parse(await c.req.json());
    return c.json(history.drop(operationId, expectedHead), 200);
  });

  app.post("/api/ledger/commits/reset", async (c) => {
    const { operationId, expectedHead } = LedgerCommitActionSchema.parse(await c.req.json());
    return c.json(history.resetTo(operationId, expectedHead), 200);
  });

  app.post("/api/obligations/:id/unpay", (c) => {
    const obligationId = c.req.param("id");
    const result = deps.ledgerService.unpayObligation(obligationId, "user:ui");
    auditService.record({
      actor: "user:ui",
      action: "obligation:unpay",
      outcome: "ok",
      entityType: "obligation",
      entityId: obligationId,
      details: { reversedTransactionId: result.reversedTransactionId },
      beforeBalances: result.beforeBalances,
      afterBalances: result.afterBalances,
    });
    return c.json(result, 200);
  });

  app.post("/api/obligations/:id/receipt", async (c) => {
    const obligationId = c.req.param("id");
    const body = AttachObligationReceiptInputSchema.parse(await c.req.json());
    deps.ledgerService.attachObligationReceipt(obligationId, body.receiptId);
    auditService.record({
      actor: "user:ui",
      action: "obligation:attach_receipt",
      outcome: "ok",
      entityType: "obligation",
      entityId: obligationId,
      details: { receiptId: body.receiptId },
    });
    return c.json({ id: obligationId, receiptId: body.receiptId }, 200);
  });

  app.get("/api/obligations/history", (c) => {
    const query = ObligationHistoryQuerySchema.parse(nonEmptyQuery(c.req.query()));
    const today = (query.today ?? formatCivilDate(new Date())) as CivilDate;
    return c.json(deps.queryService.getObligationHistory(query, today));
  });

  app.post("/api/obligations/:id/dismiss-tentative", (c) =>
    c.json(catalog.dismissTentative(c.req.param("id")), 200),
  );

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

  app.get("/api/notifications", (c) => {
    notificationService.tick(now());
    return c.json({ items: notificationService.list() });
  });

  app.post("/api/notifications/:id/read", (c) => {
    const id = NotificationIdSchema.parse(c.req.param("id"));
    notificationService.markRead(id, now());
    return c.json({ id });
  });

  app.post("/api/notifications/:id/actions/:actionId", async (c) => {
    const id = NotificationIdSchema.parse(c.req.param("id"));
    const actionId = NotificationIdSchema.parse(c.req.param("actionId"));
    const input = NotificationActionInputSchema.parse(parseJsonBody(await c.req.text()));
    const { item, result } = notificationService.runAction(id, actionId, input, now());
    auditService.record({
      actor: "user:ui",
      action: `notification:${actionId}`,
      outcome: "ok",
      entityType: item.entityType,
      entityId: item.entityId,
      details: { result },
    });
    return c.json({ item });
  });

  app.get("/api/obligation-types", (c) => c.json({ items: catalog.listObligationTypes() }));

  app.get("/api/cards", (c) => c.json({ items: catalog.listCards() }));

  app.post("/api/cards", async (c) => {
    const body = CreateCardInputSchema.parse(await c.req.json());
    return c.json({ item: catalog.createCard(body) }, 201);
  });

  app.patch("/api/cards/:id", async (c) => {
    const body = UpdateCardInputSchema.parse(await c.req.json());
    return c.json({ item: catalog.updateCard(c.req.param("id"), body) });
  });

  app.get("/api/subscriptions", (c) => c.json({ items: catalog.listSubscriptions() }));

  app.post("/api/subscriptions", async (c) => {
    const body = CreateSubscriptionInputSchema.parse(await c.req.json());
    return c.json({ item: catalog.createSubscription(body) }, 201);
  });

  app.patch("/api/subscriptions/:id", async (c) => {
    const body = UpdateSubscriptionInputSchema.parse(await c.req.json());
    return c.json({ item: catalog.updateSubscription(c.req.param("id"), body) });
  });

  app.get("/api/templates", (c) => c.json({ items: catalog.listTemplates() }));

  app.post("/api/templates", async (c) => {
    const body = CreateTemplateInputSchema.parse(await c.req.json());
    return c.json(catalog.createTemplate(body), 201);
  });

  app.patch("/api/templates/:id", async (c) => {
    const body = UpdateTemplateInputSchema.parse(await c.req.json());
    return c.json(catalog.updateTemplate(c.req.param("id"), body));
  });

  app.patch("/api/templates/:id/type", async (c) => {
    const body = ChangeTemplateTypeInputSchema.parse(await c.req.json());
    return c.json(catalog.changeTemplateType(c.req.param("id"), body));
  });

  app.get("/api/rules", (c) => c.json({ carryoverRules: catalog.listCarryoverRules() }));

  app.post("/api/rules/carryover", async (c) => {
    const body = CreateRuleCarryoverInputSchema.parse(await c.req.json());
    return c.json({ item: catalog.createCarryoverRule(body) }, 201);
  });

  app.patch("/api/rules/carryover/:id", async (c) => {
    const body = UpdateRuleCarryoverInputSchema.parse(await c.req.json());
    return c.json({ item: catalog.updateCarryoverRule(c.req.param("id"), body) }, 200);
  });

  app.delete("/api/rules/carryover/:id", (c) =>
    c.json(catalog.deleteCarryoverRule(c.req.param("id")), 200),
  );

  app.delete("/api/templates/:id", (c) => c.json(catalog.deactivateTemplate(c.req.param("id"))));

  app.get("/api/transactions", (c) => {
    const filter = QueryTransactionsFilterSchema.parse(nonEmptyQuery(c.req.query()));
    return c.json(deps.queryService.queryTransactions(filter));
  });

  app.get("/api/transactions/:id", (c) =>
    c.json(deps.queryService.getTransactionDetail(c.req.param("id"))),
  );

  app.get("/api/categories", (c) => c.json({ items: categoryService.list() }));

  app.post("/api/categories", async (c) => {
    const body = CreateCategoryInputSchema.parse(await c.req.json());
    const { created, ...category } = categoryService.create(body.name, "user:ui");
    return c.json(category, created ? 201 : 200);
  });

  app.patch("/api/categories/:id", async (c) => {
    const body = UpdateCategoryInputSchema.parse(await c.req.json());
    return c.json(categoryService.update(c.req.param("id"), body, "user:ui"));
  });

  app.get("/api/banks", (c) => c.json({ items: bankService.list() }));

  app.post("/api/banks", async (c) => {
    const body = CreateBankInputSchema.parse(await c.req.json());
    const { created, ...bank } = bankService.create(body.name, "user:ui");
    return c.json(bank, created ? 201 : 200);
  });

  app.patch("/api/banks/:id", async (c) => {
    const body = UpdateBankInputSchema.parse(await c.req.json());
    return c.json(bankService.update(c.req.param("id"), body, "user:ui"));
  });

  app.delete("/api/banks/:id", async (c) => {
    const raw = await c.req.text();
    const body = DeleteBankInputSchema.parse(raw.trim() === "" ? {} : JSON.parse(raw));
    return c.json(bankService.delete(c.req.param("id"), body.migrateToBankId, "user:ui"));
  });
  app.patch("/api/transactions/:id/category", async (c) => {
    const body = SetCategoryBodySchema.parse(await c.req.json());
    return c.json(
      categoryService.setTransactionCategory(c.req.param("id"), body.category, "user:ui"),
    );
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

    return c.json(importer.previewOfx(rawContent, accountId));
  });

  app.post("/api/import/ofx/commit", async (c) => {
    const body = OfxCommitRequestSchema.parse(await c.req.json());
    return c.json(importer.commitOfx(body), 201);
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
    const { status, limit } = ProposalListQuerySchema.parse(nonEmptyQuery(c.req.query()));
    return c.json({ items: deps.proposalService.listProposals(status, limit) });
  });

  app.get("/api/proposals/:id/changes", (c) =>
    c.json({ items: deps.proposalService.describeChanges(c.req.param("id")) }),
  );

  app.post("/api/proposals", async (c) => {
    const body = CreateProposalRequestSchema.parse(await c.req.json());
    const res = deps.proposalService.createProposal({ ...body, source: "ai" });
    return c.json(res, res.created ? 201 : 200);
  });

  app.post("/api/proposals/:id/approve", async (c) => {
    const parsed = ApproveProposalBodySchema.parse(parseJsonBody(await c.req.text()));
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
    const res = deps.proposalService.createCaptureProposal(body, formatCivilDate(new Date()));
    return c.json(res, res.created ? 201 : 200);
  });

  app.get("/api/settings", (c) => c.json({ items: settingsService.list() }));

  app.patch("/api/settings", async (c) => {
    const body = SettingUpdateSchema.parse(await c.req.json());
    const item = settingsService.set(body.key, body.value);
    auditService.record({
      actor: "user:ui",
      action: "settings:update",
      outcome: "ok",
      entityType: "setting",
      entityId: body.key,
      details: { value: item.value },
    });
    return c.json({ item });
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
    const raw = await c.req.text();
    const status = await aiChat.testConnection(
      raw ? AiConfigUpdateSchema.parse(JSON.parse(raw)) : {},
    );
    return c.json(status, status.ok ? 200 : 502);
  });

  app.post("/api/ai/models", async (c) => {
    const raw = await c.req.text();
    return c.json(await aiChat.listModels(raw ? AiConfigUpdateSchema.parse(JSON.parse(raw)) : {}));
  });

  app.get("/api/ai/capabilities", async (c) => c.json(await aiChat.capabilities()));

  app.post("/api/ai/chat", async (c) => {
    const body = AiChatRequestSchema.parse(await c.req.json());
    const result = await aiChat.chat(body, c.req.raw.signal);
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
    const data = deps.queryService.getCycleSummary({ payCycleId, today, forAi: true });
    return c.json(forAi(data));
  });

  app.get("/api/ai/read/projection", (c) => {
    const { cycles, startCycleId } = ProjectionQuerySchema.parse(nonEmptyQuery(c.req.query()));
    const data = deps.queryService.getProjection({
      cyclesCount: cycles,
      startCycleId: startCycleId as PayCycleId | undefined,
    });
    return c.json(forAi(data));
  });

  app.get("/api/ai/read/leaks", (c) => {
    const data = deps.queryService.getLeakReport();
    return c.json(forAi(data));
  });

  app.get("/api/ai/read/transactions", (c) => {
    const filter = AiTransactionsQuerySchema.parse(nonEmptyQuery(c.req.query()));
    const data = deps.queryService.queryTransactions(filter);
    return c.json(forAi(data));
  });

  app.get("/api/audit", (c) => {
    const query = AuditQuerySchema.parse(nonEmptyQuery(c.req.query()));
    return c.json(
      auditService.query({
        actorPrefix: query.actor,
        outcome: query.outcome,
        actionPrefix: query.action,
        entityType: query.entityType,
        traceId: query.traceId,
        limit: query.limit,
        offset: query.offset,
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
