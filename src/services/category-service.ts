import crypto from "node:crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import { conflict, notFound } from "../core/errors";
import type { UpdateCategoriesInput } from "../core/schemas";
import type { AgathaDbHandle } from "../db/client";
import { categories, recurringTemplates, transactions } from "../db/schema";
import type { AuditService } from "./audit-service";

export interface CategoryView {
  id: string;
  name: string;
  isActive: boolean;
  usageCount: number;
  createdAt: string;
}

export interface EnsuredCategory {
  id: string;
  name: string;
  created: boolean;
}

export interface TransactionCategoryResult {
  transactionId: string;
  category: string;
  previousCategory: string;
  categoryCreated: boolean;
}

export function ensureCategory(handle: AgathaDbHandle, rawName: string): EnsuredCategory {
  const name = rawName.trim();
  const existing = handle.db
    .select({ id: categories.id, name: categories.name })
    .from(categories)
    .where(eq(categories.name, name))
    .get();
  if (existing) return { ...existing, created: false };
  const record = {
    id: `cat-${crypto.randomUUID().slice(0, 8)}`,
    name,
    isActive: true,
    createdAt: new Date().toISOString(),
  };
  handle.db.insert(categories).values(record).run();
  return { id: record.id, name, created: true };
}

const usageCount = sql<number>`(select count(*) from ${transactions} where ${transactions.category} = ${categories.name} collate nocase)`;

export class CategoryService {
  constructor(
    private readonly handle: AgathaDbHandle,
    private readonly audit?: AuditService,
  ) {}

  private get db() {
    return this.handle.db;
  }

  list(): CategoryView[] {
    return this.db
      .select({
        id: categories.id,
        name: categories.name,
        isActive: categories.isActive,
        createdAt: categories.createdAt,
        usageCount,
      })
      .from(categories)
      .orderBy(sql`${categories.name} collate nocase`)
      .all();
  }

  get(id: string): CategoryView {
    const found = this.list().find((category) => category.id === id);
    if (!found) throw notFound("CATEGORY_NOT_FOUND", `Category ${id} not found`);
    return found;
  }

  create(name: string, actor: string): CategoryView & { created: boolean } {
    const ensured = this.handle.sqlite.transaction(() => ensureCategory(this.handle, name))();
    if (ensured.created) {
      this.audit?.record({
        actor,
        action: "category:create",
        outcome: "ok",
        entityType: "category",
        entityId: ensured.id,
        details: { name: ensured.name },
      });
    }
    return { ...this.get(ensured.id), created: ensured.created };
  }

  update(id: string, patch: { name?: string; isActive?: boolean }, actor: string): CategoryView {
    const existing = this.get(id);
    const nextName = patch.name?.trim();
    if (nextName !== undefined && nextName !== existing.name) {
      this.handle.sqlite.transaction(() => this.renameInTx(existing, nextName))();
      this.audit?.record({
        actor,
        action: "category:rename",
        outcome: "ok",
        entityType: "category",
        entityId: id,
        details: { from: existing.name, to: nextName },
      });
    }
    if (patch.isActive !== undefined && patch.isActive !== existing.isActive) {
      this.db
        .update(categories)
        .set({ isActive: patch.isActive })
        .where(eq(categories.id, id))
        .run();
      this.audit?.record({
        actor,
        action: "category:set_active",
        outcome: "ok",
        entityType: "category",
        entityId: id,
        details: { isActive: patch.isActive },
      });
    }
    return this.get(id);
  }

  private merge(sourceId: string, targetName: string, actor: string) {
    const source = this.get(sourceId);
    this.handle.sqlite.transaction(() => {
      this.db
        .update(transactions)
        .set({ category: targetName })
        .where(sql`${transactions.category} = ${source.name} collate nocase`)
        .run();
      this.db
        .update(recurringTemplates)
        .set({ category: targetName })
        .where(sql`${recurringTemplates.category} = ${source.name} collate nocase`)
        .run();
      this.db.delete(categories).where(eq(categories.id, sourceId)).run();
    })();
    this.audit?.record({
      actor,
      action: "category:merge",
      outcome: "ok",
      entityType: "category",
      entityId: sourceId,
      details: { from: source.name, into: targetName, movedTransactions: source.usageCount },
    });
  }

  private isNameTaken(name: string, exceptId: string) {
    return (
      this.db
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.name, name), ne(categories.id, exceptId)))
        .get() !== undefined
    );
  }

  private renameInTx(existing: CategoryView, nextName: string) {
    if (this.isNameTaken(nextName, existing.id)) {
      throw conflict("CATEGORY_NAME_TAKEN", `Category ${nextName} already exists`, {
        name: nextName,
      });
    }
    this.db.update(categories).set({ name: nextName }).where(eq(categories.id, existing.id)).run();
    this.db
      .update(transactions)
      .set({ category: nextName })
      .where(sql`${transactions.category} = ${existing.name} collate nocase`)
      .run();
    this.db
      .update(recurringTemplates)
      .set({ category: nextName })
      .where(sql`${recurringTemplates.category} = ${existing.name} collate nocase`)
      .run();
  }

  assertCategoryChanges(changes: UpdateCategoriesInput) {
    for (const { categoryId } of changes.renames) this.get(categoryId);
    for (const { transactionId } of changes.assignments) {
      const found = this.db
        .select({ id: transactions.id })
        .from(transactions)
        .where(eq(transactions.id, transactionId))
        .get();
      if (!found) {
        throw notFound("TRANSACTION_NOT_FOUND", `Transaction ${transactionId} not found`);
      }
    }
  }

  isMerge(categoryId: string, name: string) {
    return this.isNameTaken(name.trim(), categoryId);
  }

  applyCategoryChanges(changes: UpdateCategoriesInput, actor: string) {
    for (const { categoryId, name } of changes.renames) {
      if (this.isMerge(categoryId, name)) this.merge(categoryId, name.trim(), actor);
      else this.update(categoryId, { name }, actor);
    }
    for (const { transactionId, category } of changes.assignments) {
      this.setTransactionCategory(transactionId, category, actor);
    }
  }

  setTransactionCategory(
    transactionId: string,
    name: string,
    actor: string,
  ): TransactionCategoryResult {
    const result = this.handle.sqlite
      .transaction(() => {
        const row = this.db
          .select({
            category: transactions.category,
            transferGroupId: transactions.transferGroupId,
          })
          .from(transactions)
          .where(eq(transactions.id, transactionId))
          .get();
        if (!row) {
          throw notFound("TRANSACTION_NOT_FOUND", `Transaction ${transactionId} not found`);
        }
        const ensured = ensureCategory(this.handle, name);
        this.db
          .update(transactions)
          .set({ category: ensured.name })
          .where(
            row.transferGroupId
              ? eq(transactions.transferGroupId, row.transferGroupId)
              : eq(transactions.id, transactionId),
          )
          .run();
        return {
          transactionId,
          category: ensured.name,
          previousCategory: row.category,
          categoryCreated: ensured.created,
        };
      })
      .immediate();
    this.audit?.record({
      actor,
      action: "transaction:set_category",
      outcome: "ok",
      entityType: "transaction",
      entityId: transactionId,
      details: {
        category: result.category,
        previousCategory: result.previousCategory,
        categoryCreated: result.categoryCreated,
      },
    });
    return result;
  }
}
