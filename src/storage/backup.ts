import fs from "node:fs";
import path from "node:path";
import { type AgathaDbHandle, openAgathaDb } from "../db/client";
import { ledgerMeta, receiptAssets } from "../db/schema";

export interface BackupResult {
  snapshotDir: string;
  dbSnapshotPath: string;
  receiptCount: number;
  createdAt: string;
}

export interface AutoBackupStatus {
  enabled: boolean;
  intervalMs: number;
  lastBackupAt: string | null;
  lastBackedUpRevision: number | null;
  lastBackedUpReceiptCount: number | null;
  lastSnapshotDir: string | null;
  dirty: boolean;
  lastError: string | null;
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

export function backupBeforeHistoryChange(
  options: { handle: AgathaDbHandle; dataDir: string; backupDir: string },
  kind: "initial" | "change",
) {
  createAtomicBackup({
    handle: options.handle,
    dataDir: options.dataDir,
    backupDir: path.join(options.backupDir, kind === "initial" ? "history-initial" : "history"),
  });
}

export class AutoBackupScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastBackupAt: string | null = null;
  private lastBackedUpRevision: number | null = null;
  private lastBackedUpReceiptCount: number | null = null;
  private lastSnapshotDir: string | null = null;
  private lastError: string | null = null;

  constructor(
    private readonly options: {
      handle: AgathaDbHandle;
      dataDir: string;
      backupDir: string;
      intervalMs?: number;
      maxSnapshots?: number;
    },
  ) {}

  private getCurrentState(): { revision: number; receiptCount: number } {
    const meta = this.options.handle.db.select().from(ledgerMeta).all()[0];
    const receiptCount = this.options.handle.db.select().from(receiptAssets).all().length;
    return { revision: meta?.revision ?? 0, receiptCount };
  }

  isDirty(): boolean {
    const { revision, receiptCount } = this.getCurrentState();
    return (
      this.lastBackedUpRevision === null ||
      revision !== this.lastBackedUpRevision ||
      receiptCount !== this.lastBackedUpReceiptCount
    );
  }

  runIfDirty(): BackupResult | null {
    if (!this.isDirty()) {
      return null;
    }
    try {
      const { revision, receiptCount } = this.getCurrentState();
      const res = createAtomicBackup({
        handle: this.options.handle,
        dataDir: this.options.dataDir,
        backupDir: this.options.backupDir,
        maxSnapshots: this.options.maxSnapshots,
      });
      this.lastBackupAt = res.createdAt;
      this.lastBackedUpRevision = revision;
      this.lastBackedUpReceiptCount = receiptCount;
      this.lastSnapshotDir = res.snapshotDir;
      this.lastError = null;
      return res;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : "Auto-backup failed";
      return null;
    }
  }

  start(): void {
    if (this.timer) return;
    const intervalMs = this.options.intervalMs ?? 300_000;
    this.timer = setInterval(() => {
      this.runIfDirty();
    }, intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  getStatus(): AutoBackupStatus {
    return {
      enabled: this.timer !== null,
      intervalMs: this.options.intervalMs ?? 300_000,
      lastBackupAt: this.lastBackupAt,
      lastBackedUpRevision: this.lastBackedUpRevision,
      lastBackedUpReceiptCount: this.lastBackedUpReceiptCount,
      lastSnapshotDir: this.lastSnapshotDir,
      dirty: this.isDirty(),
      lastError: this.lastError,
    };
  }
}

if (import.meta.main) {
  const dataDir = process.env.AGATHA_DATA_DIR || "./data";
  const backupDir = process.env.AGATHA_BACKUP_DIR || "./backups";
  const handle = openAgathaDb();
  try {
    const res = createAtomicBackup({ handle, dataDir, backupDir });
    console.log(`Backup created at ${res.snapshotDir} (${res.receiptCount} receipts).`);
  } finally {
    handle.close();
  }
}
