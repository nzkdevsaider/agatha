import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type AgathaDbHandle, openAgathaDb } from "../../src/db/client";
import { DEFAULT_SEED_CONFIG, seedAgathaDb } from "../../src/db/seed";
import { createNotificationService, moduleSettingDefinitions } from "../../src/modules/registry";
import { type AgathaAppDeps, createAgathaApp } from "../../src/server/routes";
import { AuditService } from "../../src/services/audit-service";
import { BankService } from "../../src/services/bank-service";
import { CatalogService } from "../../src/services/catalog-service";
import { CategoryService } from "../../src/services/category-service";
import { LedgerService } from "../../src/services/ledger-service";
import type { NotificationService } from "../../src/services/notification-service";
import { ProposalService } from "../../src/services/proposal-service";
import { QueryProjectionService } from "../../src/services/query-projection-service";
import { SettingsService } from "../../src/services/settings-service";
import { ReceiptStore } from "../../src/storage/receipts";

export interface TestEnv {
  tempDir: string;
  dataDir: string;
  backupDir: string;
  handle: AgathaDbHandle;
  ledgerService: LedgerService;
  queryService: QueryProjectionService;
  proposalService: ProposalService;
  receiptStore: ReceiptStore;
  catalogService: CatalogService;
  auditService: AuditService;
  settingsService: SettingsService;
  notificationService: NotificationService;
  categoryService: CategoryService;
  bankService: BankService;
  cleanup: () => void;
}

export function createTestEnv(): TestEnv {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agatha-test-"));
  const dataDir = path.join(tempDir, "data");
  const backupDir = path.join(tempDir, "backups");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(backupDir, { recursive: true });

  const handle = openAgathaDb({
    dbPath: path.join(dataDir, "agatha.db"),
    migrationsDir: path.resolve(process.cwd(), "drizzle"),
  });
  seedAgathaDb(handle, DEFAULT_SEED_CONFIG);

  const ledgerService = new LedgerService(handle);
  const queryService = new QueryProjectionService(handle, ledgerService);
  const receiptStore = new ReceiptStore(handle, dataDir);
  const catalogService = new CatalogService(handle, ledgerService);
  const auditService = new AuditService(handle, ledgerService);
  const settingsService = new SettingsService(handle, moduleSettingDefinitions());
  const categoryService = new CategoryService(handle, auditService);
  const bankService = new BankService(handle, auditService);
  const proposalService = new ProposalService(
    handle,
    ledgerService,
    categoryService,
    catalogService,
    bankService,
  );
  const notificationService = createNotificationService(handle, {
    queryService,
    ledgerService,
    proposalService,
    catalogService,
    auditService,
    settingsService,
    categoryService,
    bankService,
  });

  return {
    tempDir,
    dataDir,
    backupDir,
    handle,
    ledgerService,
    queryService,
    proposalService,
    receiptStore,
    catalogService,
    auditService,
    settingsService,
    notificationService,
    categoryService,
    bankService,
    cleanup: () => {
      handle.close();
      try {
        fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      } catch {
        // On Windows, SQLite WAL shm handles may release asynchronously after process exit
      }
    },
  };
}

export function createTestApp(env: TestEnv, overrides: Partial<AgathaAppDeps> = {}) {
  return createAgathaApp({
    handle: env.handle,
    ledgerService: env.ledgerService,
    queryService: env.queryService,
    proposalService: env.proposalService,
    receiptStore: env.receiptStore,
    dataDir: env.dataDir,
    backupDir: env.backupDir,
    ...overrides,
  });
}
