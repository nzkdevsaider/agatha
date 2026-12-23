import { eq } from "drizzle-orm";
import type { AgathaDbHandle } from "./client";
import { settings } from "./schema";

export const EMPTIED_KEY = "system.emptied";

export function isEmptied(handle: AgathaDbHandle): boolean {
  return !!handle.db.select().from(settings).where(eq(settings.key, EMPTIED_KEY)).get();
}

export function markEmptied(handle: AgathaDbHandle): void {
  handle.db
    .insert(settings)
    .values({ key: EMPTIED_KEY, valueJson: "true", updatedAt: new Date().toISOString() })
    .onConflictDoNothing()
    .run();
}
