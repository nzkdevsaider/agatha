import { eq } from "drizzle-orm";
import { z } from "zod";
import { CURRENCY_KEY, resolveCurrency } from "../core/currency";
import { invalid, notFound } from "../core/errors";
import type { AgathaDbHandle } from "../db/client";
import { settings } from "../db/schema";

export type SettingValue = string | number | boolean;

export type SettingDefinition =
  | { key: string; type: "switch"; default: boolean }
  | { key: string; type: "text"; default: string; maxLength?: number }
  | { key: string; type: "number"; default: number; min: number; max: number }
  | { key: string; type: "select"; default: string; options: [string, ...string[]] };

export type ModuleSettingDefinition = SettingDefinition & { module: string };

function validatorFor(definition: SettingDefinition): z.ZodType<SettingValue> {
  switch (definition.type) {
    case "switch":
      return z.boolean();
    case "text":
      return z.string().max(definition.maxLength ?? 200);
    case "number":
      return z.number().int().min(definition.min).max(definition.max);
    case "select":
      return z.enum(definition.options);
  }
}

export function storedCurrency(handle: AgathaDbHandle): string {
  return resolveCurrency(new SettingsService(handle, []).read(CURRENCY_KEY));
}

export class SettingsService {
  constructor(
    private readonly handle: AgathaDbHandle,
    private readonly definitions: ModuleSettingDefinition[],
  ) {}

  list() {
    return this.definitions.map((definition) => ({
      ...definition,
      value: this.get(definition.key),
    }));
  }

  get<T extends SettingValue>(key: string): T {
    const definition = this.definitionOf(key);
    const stored = this.read(key);
    const parsed = validatorFor(definition).safeParse(stored);
    return (parsed.success ? parsed.data : definition.default) as T;
  }

  set(key: string, value: unknown) {
    const definition = this.definitionOf(key);
    const parsed = validatorFor(definition).safeParse(value);
    if (!parsed.success) {
      throw invalid("SETTING_INVALID", `Invalid value for setting ${key}`, parsed.error.issues);
    }
    this.write(key, parsed.data);
    return { ...definition, value: parsed.data };
  }

  read(key: string): unknown {
    const row = this.handle.db.select().from(settings).where(eq(settings.key, key)).get();
    return row ? JSON.parse(row.valueJson) : undefined;
  }

  write(key: string, value: unknown): void {
    const row = { key, valueJson: JSON.stringify(value), updatedAt: new Date().toISOString() };
    this.handle.db
      .insert(settings)
      .values(row)
      .onConflictDoUpdate({
        target: settings.key,
        set: { valueJson: row.valueJson, updatedAt: row.updatedAt },
      })
      .run();
  }

  private definitionOf(key: string): ModuleSettingDefinition {
    const definition = this.definitions.find((item) => item.key === key);
    if (!definition) throw notFound("SETTING_NOT_FOUND", `Unknown setting ${key}`);
    return definition;
  }
}
