import crypto from "node:crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import { cardLabel } from "../core/credit-card";
import { conflict, notFound } from "../core/errors";
import type { AgathaDbHandle } from "../db/client";
import { accounts, banks, cards } from "../db/schema";
import type { AuditService } from "./audit-service";

export interface BankView {
  id: string;
  name: string;
  isActive: boolean;
  usageCount: number;
  createdAt: string;
}

export interface EnsuredBank {
  id: string;
  name: string;
  created: boolean;
}

export function ensureBank(handle: AgathaDbHandle, rawName: string): EnsuredBank {
  const name = rawName.trim();
  const existing = handle.db
    .select({ id: banks.id, name: banks.name })
    .from(banks)
    .where(eq(banks.name, name))
    .get();
  if (existing) return { ...existing, created: false };
  const record = {
    id: `bank-${crypto.randomUUID().slice(0, 8)}`,
    name,
    isActive: true,
    createdAt: new Date().toISOString(),
  };
  handle.db.insert(banks).values(record).run();
  return { id: record.id, name, created: true };
}

export function resolveBankName(
  handle: AgathaDbHandle,
  rawName: string | null | undefined,
): string | null | undefined {
  if (rawName === undefined) return undefined;
  if (rawName === null || rawName.trim() === "") return null;
  return ensureBank(handle, rawName).name;
}

const matchesBank = (column: typeof accounts.bank | typeof cards.bank, name: string) =>
  sql`trim(${column}) = ${name} collate nocase`;

const usageCount = sql<number>`(select count(*) from accounts a where trim(a.bank) = banks.name collate nocase) + (select count(*) from cards c where trim(c.bank) = banks.name collate nocase)`;

export class BankService {
  constructor(
    private readonly handle: AgathaDbHandle,
    private readonly audit?: AuditService,
  ) {}

  private get db() {
    return this.handle.db;
  }

  list(): BankView[] {
    return this.db
      .select({
        id: banks.id,
        name: banks.name,
        isActive: banks.isActive,
        createdAt: banks.createdAt,
        usageCount,
      })
      .from(banks)
      .orderBy(sql`${banks.name} collate nocase`)
      .all();
  }

  get(id: string): BankView {
    const found = this.list().find((bank) => bank.id === id);
    if (!found) throw notFound("BANK_NOT_FOUND", `Bank ${id} not found`);
    return found;
  }

  create(name: string, actor: string): BankView & { created: boolean } {
    const ensured = this.handle.sqlite.transaction(() => ensureBank(this.handle, name))();
    if (ensured.created) {
      this.audit?.record({
        actor,
        action: "bank:create",
        outcome: "ok",
        entityType: "bank",
        entityId: ensured.id,
        details: { name: ensured.name },
      });
    }
    return { ...this.get(ensured.id), created: ensured.created };
  }

  update(id: string, patch: { name?: string; isActive?: boolean }, actor: string): BankView {
    const existing = this.get(id);
    const nextName = patch.name?.trim();
    if (nextName !== undefined && nextName !== existing.name) {
      this.handle.sqlite.transaction(() => this.renameInTx(existing, nextName))();
      this.audit?.record({
        actor,
        action: "bank:rename",
        outcome: "ok",
        entityType: "bank",
        entityId: id,
        details: { from: existing.name, to: nextName },
      });
    }
    if (patch.isActive !== undefined && patch.isActive !== existing.isActive) {
      this.db.update(banks).set({ isActive: patch.isActive }).where(eq(banks.id, id)).run();
      this.audit?.record({
        actor,
        action: "bank:set_active",
        outcome: "ok",
        entityType: "bank",
        entityId: id,
        details: { isActive: patch.isActive },
      });
    }
    return this.get(id);
  }

  private renameInTx(existing: BankView, nextName: string) {
    const taken = this.db
      .select({ id: banks.id })
      .from(banks)
      .where(and(eq(banks.name, nextName), ne(banks.id, existing.id)))
      .get();
    if (taken) {
      throw conflict("BANK_NAME_TAKEN", `Bank ${nextName} already exists`, { name: nextName });
    }
    this.refreshDerivedCardAccountNames(existing.name, nextName);
    this.db.update(banks).set({ name: nextName }).where(eq(banks.id, existing.id)).run();
    this.db
      .update(accounts)
      .set({ bank: nextName })
      .where(matchesBank(accounts.bank, existing.name))
      .run();
    this.db
      .update(cards)
      .set({ bank: nextName })
      .where(matchesBank(cards.bank, existing.name))
      .run();
  }

  private refreshDerivedCardAccountNames(currentName: string, nextName: string) {
    const creditCards = this.db
      .select({
        accountId: cards.accountId,
        bank: cards.bank,
        last4: cards.last4,
        accountName: accounts.name,
      })
      .from(cards)
      .innerJoin(accounts, eq(accounts.id, cards.accountId))
      .where(and(eq(cards.kind, "credit"), matchesBank(cards.bank, currentName)))
      .all();
    for (const card of creditCards) {
      if (card.accountName !== cardLabel(card.bank, card.last4)) continue;
      this.db
        .update(accounts)
        .set({ name: cardLabel(nextName, card.last4) })
        .where(eq(accounts.id, card.accountId))
        .run();
    }
  }
}
