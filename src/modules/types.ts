import { z } from "zod";
import { CURRENCY_KEY, resolveCurrency } from "../core/currency";
import { cents, formatMoney } from "../core/money";
import { CivilDateSchema, PayCycleIdSchema } from "../core/schemas";
import type { AuditService } from "../services/audit-service";
import type { BankService } from "../services/bank-service";
import type { CatalogService } from "../services/catalog-service";
import type { CategoryService } from "../services/category-service";
import type { LedgerService } from "../services/ledger-service";
import type { NotificationService, NotificationSource } from "../services/notification-service";
import type { ProposalService } from "../services/proposal-service";
import type { QueryProjectionService } from "../services/query-projection-service";
import type { SettingDefinition, SettingsService } from "../services/settings-service";

export interface ModuleDeps {
  queryService: QueryProjectionService;
  ledgerService: LedgerService;
  proposalService: ProposalService;
  catalogService: CatalogService;
  auditService: AuditService;
  settingsService: SettingsService;
  notificationService: NotificationService;
  categoryService: CategoryService;
  bankService: BankService;
}

export type NotificationDeps = Omit<ModuleDeps, "notificationService">;

export interface ModuleTool {
  name: string;
  description: string;
  input: z.ZodRawShape;
  execute: (args: unknown) => unknown;
}

export interface AgathaModule {
  id: string;
  tools: (deps: ModuleDeps) => ModuleTool[];
  settings?: SettingDefinition[];
  notifications?: (deps: NotificationDeps) => Omit<NotificationSource, "module">;
}

export function moduleTool<S extends z.ZodRawShape>(
  name: string,
  description: string,
  input: S,
  run: (args: z.output<z.ZodObject<S>>) => unknown,
): ModuleTool {
  const schema = z.object(input);
  return { name, description, input, execute: (args) => run(schema.parse(args ?? {})) };
}

export const money = (settingsService: SettingsService, amount: number) =>
  formatMoney(cents(amount), resolveCurrency(settingsService.get(CURRENCY_KEY)));

export const cycleInput = {
  payCycleId: PayCycleIdSchema.optional(),
  today: CivilDateSchema.optional(),
};
