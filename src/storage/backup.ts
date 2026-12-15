import fs from "node:fs";
import path from "node:path";
import { type AgathaDbHandle, openAgathaDb } from "../db/client";

export interface BackupResult {
  snapshotDir: string;
  dbSnapshotPath: string;
  receiptCount: number;
  createdAt: string;
}

export function createAtomicBackup(options: {
  handle: AgathaDbHandle;
  dataDir: string;
  backupDir: string;
  maxSnapshots?: number;
}): BackupResult {
  const maxSnapshots = options.maxSnapshots ?? 14;
  const createdAt = new Date().toISOString();
  const stamp = createdAt.replace(/[:.]/g, "-");
  const snapshotDir = path.join(options.backupDir, `snapshot-${stamp}`);
  fs.mkdirSync(snapshotDir, { recursive: true });

  const dbSnapshotPath = path.join(snapshotDir, "agatha.db");
  // Atomic SQLite backup supported natively by bun:sqlite
  options.handle.sqlite.query("VACUUM INTO ?").run(dbSnapshotPath);

  const srcReceipts = path.join(options.dataDir, "receipts");
  const dstReceipts = path.join(snapshotDir, "receipts");
  let receiptCount = 0;
  if (fs.existsSync(srcReceipts)) {
    fs.mkdirSync(dstReceipts, { recursive: true });
    for (const file of fs.readdirSync(srcReceipts)) {
      fs.copyFileSync(path.join(srcReceipts, file), path.join(dstReceipts, file));
      receiptCount++;
    }
  }

  // Prune old snapshots beyond retention limit
  const entries = fs
    .readdirSync(options.backupDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith("snapshot-"))
    .map((d) => d.name)
    .sort();

  while (entries.length > maxSnapshots) {
    const oldest = entries.shift();
    if (oldest) {
      fs.rmSync(path.join(options.backupDir, oldest), { recursive: true, force: true });
    }
  }

  return { snapshotDir, dbSnapshotPath, receiptCount, createdAt };
}

if (import.meta.main) {
  const dataDir = process.env.AGATHA_DATA_DIR ?? "./data";
  const backupDir = process.env.AGATHA_BACKUP_DIR ?? "./backups";
  const handle = openAgathaDb();
  try {
    const res = createAtomicBackup({ handle, dataDir, backupDir });
    console.log(`Backup created at ${res.snapshotDir} (${res.receiptCount} receipts).`);
  } finally {
    handle.close();
  }
}
