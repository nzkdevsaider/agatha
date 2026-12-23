import crypto from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import type { AgathaDbHandle } from "../db/client";
import { auditEvents } from "../db/schema";
import type { LedgerService } from "./ledger-service";

const SENSITIVE_KEY_PATTERN =
  /(api[_-]?key|token|secret|password|authorization|cookie|account[_-]?number)/i;
const MAX_DETAILS_CHARS = 4096;

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[TRUNCATED]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  }
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeValue(item, depth + 1));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = "[REDACTED]";
    } else {
      out[k] = sanitizeValue(v, depth + 1);
    }
  }
  return out;
}

function serializeDetails(details: unknown): string | null {
  if (details === undefined) return null;
  try {
    const raw = JSON.stringify(sanitizeValue(details));
    return raw.length > MAX_DETAILS_CHARS ? `${raw.slice(0, MAX_DETAILS_CHARS)}…` : raw;
  } catch {
    return null;
  }
}

export interface RecordAuditEventInput {
  traceId?: string;
  actor: string;
  action: string;
  outcome: "ok" | "error";
  entityType?: string | null;
  entityId?: string | null;
  details?: unknown;
  errorCode?: string | null;
  errorMessage?: string | null;
  beforeBalances?: Record<string, number>;
  afterBalances?: Record<string, number>;
  invariantCheckPassed?: boolean;
}

export interface AuditEventFilter {
  actorPrefix?: string;
  outcome?: "ok" | "error";
  actionPrefix?: string;
  entityType?: string;
  traceId?: string;
  limit?: number;
  offset?: number;
}

export class AuditService {
  constructor(
    private readonly handle: AgathaDbHandle,
    private readonly ledgerService: LedgerService,
  ) {}

  record(input: RecordAuditEventInput): string {
    const traceId = input.traceId ?? `tr-${crypto.randomUUID()}`;
    try {
      const revision = this.ledgerService.getLedgerRevision();
      const beforeJson = JSON.stringify(input.beforeBalances ?? {});
      const afterJson = JSON.stringify(input.afterBalances ?? {});
      this.handle.db
        .insert(auditEvents)
        .values({
          traceId,
          actor: input.actor,
          action: input.action,
          outcome: input.outcome,
          entityType: input.entityType ?? null,
          entityId: input.entityId ?? null,
          detailsJson: serializeDetails(input.details),
          errorCode: input.errorCode ?? null,
          errorMessage: input.errorMessage ? input.errorMessage.slice(0, 500) : null,
          ledgerRevision: revision,
          beforeBalancesJson: beforeJson,
          afterBalancesJson: afterJson,
          invariantCheckPassed: input.invariantCheckPassed ?? input.outcome === "ok",
          createdAt: new Date().toISOString(),
        })
        .run();
    } catch {
      // Audit logging must never crash or mask the primary operation/error.
    }
    return traceId;
  }

  query(filter: AuditEventFilter = {}) {
    const limit = Math.trunc(Math.min(Math.max(filter.limit ?? 50, 1), 100));
    const offset = Math.trunc(Math.max(filter.offset ?? 0, 0));
    const startsWith = (column: SQLiteColumn, prefix: string) =>
      sql`lower(${column}) like ${`${prefix.toLowerCase().replace(/[!%_]/g, "!$&")}%`} escape '!'`;

    const where = and(
      filter.actorPrefix ? startsWith(auditEvents.actor, filter.actorPrefix) : undefined,
      filter.outcome ? eq(auditEvents.outcome, filter.outcome) : undefined,
      filter.actionPrefix ? startsWith(auditEvents.action, filter.actionPrefix) : undefined,
      filter.entityType ? eq(auditEvents.entityType, filter.entityType) : undefined,
      filter.traceId ? eq(auditEvents.traceId, filter.traceId) : undefined,
    );

    const total =
      this.handle.db.select({ count: sql<number>`count(*)` }).from(auditEvents).where(where).get()
        ?.count ?? 0;
    const rows = this.handle.db
      .select()
      .from(auditEvents)
      .where(where)
      .orderBy(desc(auditEvents.id))
      .limit(limit)
      .offset(offset)
      .all();
    const items = rows.map((row) => ({
      id: row.id,
      traceId: row.traceId,
      actor: row.actor,
      action: row.action,
      outcome: row.outcome as "ok" | "error",
      entityType: row.entityType,
      entityId: row.entityId,
      detailsJson: row.detailsJson,
      errorCode: row.errorCode,
      errorMessage: row.errorMessage,
      ledgerRevision: row.ledgerRevision,
      invariantCheckPassed: row.invariantCheckPassed,
      createdAt: row.createdAt,
    }));

    return { total, limit, offset, items };
  }
}
