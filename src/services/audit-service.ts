import crypto from "node:crypto";
import { desc } from "drizzle-orm";
import type { AgathaDbHandle } from "../db/client";
import { auditEvents } from "../db/schema";
import type { LedgerService } from "./ledger-service";

const SENSITIVE_KEY_PATTERN = /(api[_-]?key|token|secret|password|authorization|cookie)/i;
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
    const limit = Math.min(Math.max(filter.limit ?? 50, 1), 100);
    const offset = Math.max(filter.offset ?? 0, 0);

    let rows = this.handle.db.select().from(auditEvents).orderBy(desc(auditEvents.id)).all();

    if (filter.actorPrefix) {
      const prefix = filter.actorPrefix.toLowerCase();
      rows = rows.filter((r) => r.actor.toLowerCase().startsWith(prefix));
    }
    if (filter.outcome) {
      rows = rows.filter((r) => r.outcome === filter.outcome);
    }
    if (filter.actionPrefix) {
      const prefix = filter.actionPrefix.toLowerCase();
      rows = rows.filter((r) => r.action.toLowerCase().startsWith(prefix));
    }
    if (filter.entityType) {
      rows = rows.filter((r) => r.entityType === filter.entityType);
    }
    if (filter.traceId) {
      rows = rows.filter((r) => r.traceId === filter.traceId);
    }

    const total = rows.length;
    const items = rows.slice(offset, offset + limit).map((row) => ({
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
