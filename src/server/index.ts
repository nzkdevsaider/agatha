import { cents } from "../core/money";
import { openAgathaDb, runIntegrityCheck } from "../db/client";
import { loadSeedConfig, seedAgathaDb } from "../db/seed";
import { createNotificationService, moduleSettingDefinitions } from "../modules/registry";
import { AiChatService } from "../services/ai-chat-service";
import { AuditService } from "../services/audit-service";
import { BankService } from "../services/bank-service";
import { CatalogService } from "../services/catalog-service";
import { CategoryService } from "../services/category-service";
import { LedgerHistory } from "../services/ledger-history";
import { LedgerService } from "../services/ledger-service";
import { ProposalService } from "../services/proposal-service";
import { QueryProjectionService } from "../services/query-projection-service";
import { SettingsService } from "../services/settings-service";
import { AutoBackupScheduler, backupBeforeHistoryChange } from "../storage/backup";
import { ReceiptStore } from "../storage/receipts";
import { createAgathaApp } from "./routes";

export function startAgathaServer() {
  const dataDir = process.env.AGATHA_DATA_DIR || "./data";
  const backupDir = process.env.AGATHA_BACKUP_DIR || "./backups";
  const host = process.env.AGATHA_BIND_HOST ?? "127.0.0.1";
  const port = Number(process.env.AGATHA_PORT ?? 3001);
  const autoBackupIntervalMs = Number(process.env.AGATHA_AUTO_BACKUP_INTERVAL_MS ?? 300_000);

  const handle = openAgathaDb();
  seedAgathaDb(handle);

  const integrity = runIntegrityCheck(handle.sqlite);
  if (!integrity.ok) {
    throw new Error(`SQLite integrity check failed: ${integrity.result}`);
  }

  new LedgerHistory(handle, (kind) =>
    backupBeforeHistoryChange({ handle, dataDir, backupDir }, kind),
  ).initialize();

  const ledgerService = new LedgerService(handle);
  const queryService = new QueryProjectionService(handle, ledgerService, {
    expectedNetIncomePerCycleCents: cents(loadSeedConfig(dataDir).expectedBiweeklyNetCents),
  });
  const receiptStore = new ReceiptStore(handle, dataDir);
  const auditService = new AuditService(handle, ledgerService);
  const catalogService = new CatalogService(handle, ledgerService, auditService);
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
  const aiChatService = new AiChatService({
    queryService,
    ledgerService,
    proposalService,
    catalogService,
    auditService,
    settingsService,
    notificationService,
    categoryService,
    bankService,
  });
  const autoBackup = new AutoBackupScheduler({
    handle,
    dataDir,
    backupDir,
    intervalMs: autoBackupIntervalMs,
  });

  const receiptHealth = receiptStore.verifyReceiptsOnDisk();
  if (receiptHealth.missingIds.length > 0) {
    console.warn(`Missing receipt files on disk: ${receiptHealth.missingIds.join(", ")}`);
  }

  // Initial baseline snapshot + 5-minute dirty-check auto-backup
  autoBackup.runIfDirty();
  autoBackup.start();

  const dispatchNotifications = async () => {
    try {
      const now = new Date();
      notificationService.tick(now);
      await notificationService.deliver(now);
    } catch (err) {
      console.error("Notification dispatch failed", err);
    }
  };
  const notificationCron = Bun.cron("* * * * *", dispatchNotifications);
  notificationCron.unref();
  void dispatchNotifications();

  const app = createAgathaApp({
    handle,
    ledgerService,
    queryService,
    proposalService,
    receiptStore,
    aiChatService,
    auditService,
    catalogService,
    settingsService,
    notificationService,
    categoryService,
    bankService,
    autoBackup,
    dataDir,
    backupDir,
  });

  const server = Bun.serve({
    hostname: host,
    port,
    fetch: app.fetch,
  });

  console.log(`Agatha server listening on http://${host}:${server.port}`);
  return { server, handle, autoBackup, notificationCron };
}

if (import.meta.main) {
  startAgathaServer();
}
