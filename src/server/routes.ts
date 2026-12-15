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
import {
  CivilDateSchema,
  CreateProposalInputSchema,
  CreateTransactionInputSchema,
  MobileCaptureInputSchema,
  PayCycleIdSchema,
  PayObligationInputSchema,
  QueryTransactionsFilterSchema,
  ReconcileCreditCardInputSchema,
  UpdateTemplateInputSchema,
} from "../core/schemas";
import { type AgathaDbHandle, runIntegrityCheck } from "../db/client";
import { recurringTemplates } from "../db/schema";
import type { LedgerService } from "../services/ledger-service";
import { ProposalError, type ProposalService } from "../services/proposal-service";
import {
  type QueryProjectionService,
  enforcePayloadBudget,
} from "../services/query-projection-service";
import { createAtomicBackup } from "../storage/backup";
import type { ReceiptStore } from "../storage/receipts";
import { createAuthGuard } from "./auth-guard";

export interface AgathaAppDeps {
  handle: AgathaDbHandle;
  ledgerService: LedgerService;
  queryService: QueryProjectionService;
  proposalService: ProposalService;
  receiptStore: ReceiptStore;
  dataDir: string;
  backupDir: string;
  captureToken?: string;
  redactAiPii?: boolean;
  staticDistDir?: string;
}

export function createAgathaApp(deps: AgathaAppDeps): Hono {
  const app = new Hono();
  const redactPii = deps.redactAiPii ?? process.env.AGATHA_AI_REDACT_PII !== "false";

  app.onError((err, c) => {
    if (err instanceof ZodError) {
      return c.json({ error: "VALIDATION_ERROR", details: err.flatten() }, 400);
    }
    if (err instanceof ProposalError) {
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
    if (err.message === "RECEIPT_TOO_LARGE") {
      return c.json({ error: "PAYLOAD_TOO_LARGE", message: "Receipt exceeds 10 MB limit" }, 413);
    }
    if (err.message === "UNSUPPORTED_MEDIA_TYPE") {
      return c.json(
        {
          error: "UNSUPPORTED_MEDIA_TYPE",
          message: "Accepted receipt formats: JPEG, PNG, WebP, or PDF",
        },
        415,
      );
    }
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
    return c.json({ ...cycle, forecast: projection.rows });
  });

  app.get("/api/cycles/:id", (c) => {
    const payCycleId = PayCycleIdSchema.parse(c.req.param("id")) as PayCycleId;
    const todayParam = c.req.query("today");
    const today = (
      todayParam ? CivilDateSchema.parse(todayParam) : formatCivilDate(new Date())
    ) as CivilDate;
    return c.json(deps.queryService.getCycleSummary({ payCycleId, today, redactPii: false }));
  });

  app.post("/api/obligations/:id/pay", async (c) => {
    const obligationId = c.req.param("id");
    const body = PayObligationInputSchema.parse(await c.req.json());
    const result = deps.ledgerService.payObligation(obligationId, body, "user:ui");
    return c.json(result, 200);
  });

  app.get("/api/templates", (c) => {
    const rows = deps.handle.db.select().from(recurringTemplates).all();
    return c.json({ items: rows });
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
    deps.handle.db
      .update(recurringTemplates)
      .set({
        expectedCents: body.expectedCents ?? existing.expectedCents,
        dueDay: body.dueDay ?? existing.dueDay,
        isActive: body.isActive ?? existing.isActive,
      })
      .where(eq(recurringTemplates.id, id))
      .run();
    const updated = deps.handle.db
      .select()
      .from(recurringTemplates)
      .where(eq(recurringTemplates.id, id))
      .get();
    return c.json(updated);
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
    const status =
      statusParam === "pending" || statusParam === "approved" || statusParam === "rejected"
        ? statusParam
        : undefined;
    return c.json({ items: deps.proposalService.listProposals(status) });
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
    return c.json(res, 200);
  });

  app.post("/api/proposals/:id/reject", (c) => {
    return c.json(deps.proposalService.rejectProposal(c.req.param("id")), 200);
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

  // Bounded AI read endpoints
  app.get("/api/ai/read/cycle-summary", (c) => {
    const payCycleId = c.req.query("payCycleId")
      ? (PayCycleIdSchema.parse(c.req.query("payCycleId")) as PayCycleId)
      : undefined;
    const today = c.req.query("today")
      ? (CivilDateSchema.parse(c.req.query("today")) as CivilDate)
      : undefined;
    const data = deps.queryService.getCycleSummary({ payCycleId, today, redactPii });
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

  app.post("/api/backup", (c) => {
    const res = createAtomicBackup({
      handle: deps.handle,
      dataDir: deps.dataDir,
      backupDir: deps.backupDir,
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
