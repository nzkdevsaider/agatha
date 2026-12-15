import { openAgathaDb, runIntegrityCheck } from "../db/client";
import { seedAgathaDb } from "../db/seed";
import { LedgerService } from "../services/ledger-service";
import { ProposalService } from "../services/proposal-service";
import { QueryProjectionService } from "../services/query-projection-service";
import { ReceiptStore } from "../storage/receipts";
import { createAgathaApp } from "./routes";

export function startAgathaServer() {
  const dataDir = process.env.AGATHA_DATA_DIR ?? "./data";
  const backupDir = process.env.AGATHA_BACKUP_DIR ?? "./backups";
  const host = process.env.AGATHA_BIND_HOST ?? "127.0.0.1";
  const port = Number(process.env.AGATHA_PORT ?? 3001);

  const handle = openAgathaDb();
  seedAgathaDb(handle);

  const integrity = runIntegrityCheck(handle.sqlite);
  if (!integrity.ok) {
    throw new Error(`SQLite integrity check failed: ${integrity.result}`);
  }

  const ledgerService = new LedgerService(handle);
  const queryService = new QueryProjectionService(handle, ledgerService);
  const proposalService = new ProposalService(handle, ledgerService);
  const receiptStore = new ReceiptStore(handle, dataDir);
  const receiptHealth = receiptStore.verifyReceiptsOnDisk();
  if (receiptHealth.missingIds.length > 0) {
    console.warn(`Missing receipt files on disk: ${receiptHealth.missingIds.join(", ")}`);
  }

  const app = createAgathaApp({
    handle,
    ledgerService,
    queryService,
    proposalService,
    receiptStore,
    dataDir,
    backupDir,
  });

  const server = Bun.serve({
    hostname: host,
    port,
    fetch: app.fetch,
  });

  console.log(`Agatha server listening on http://${host}:${server.port}`);
  return { server, handle };
}

if (import.meta.main) {
  startAgathaServer();
}
