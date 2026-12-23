import fs from "node:fs";
import path from "node:path";
import { conflict } from "../core/errors";
import type { AgathaDbHandle } from "../db/client";
import { EMPTIED_KEY } from "../db/emptied";

const KEPT_TABLES = new Set(["_agatha_migrations", "ledger_meta", "obligation_types"]);
const SNAPSHOT_FOLDER = /^snapshot-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;
const HISTORY_FOLDERS = ["history", "history-initial"];

function removeSnapshots(folder: string) {
  if (!fs.existsSync(folder)) return;
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    if (entry.isDirectory() && SNAPSHOT_FOLDER.test(entry.name)) {
      fs.rmSync(path.join(folder, entry.name), { recursive: true, force: true });
    }
  }
}

function removeAgathaFiles(dataDir: string, backupDir: string) {
  removeSnapshots(backupDir);
  for (const name of HISTORY_FOLDERS) {
    const folder = path.join(backupDir, name);
    removeSnapshots(folder);
    if (fs.existsSync(folder) && fs.readdirSync(folder).length === 0) fs.rmdirSync(folder);
  }
  fs.rmSync(path.join(dataDir, "receipts"), { recursive: true, force: true });
}

export function wipeDatabase(options: {
  handle: AgathaDbHandle;
  dataDir: string;
  backupDir: string;
}) {
  const { sqlite } = options.handle;
  const tables = sqlite
    .query<{ name: string }, []>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    )
    .all()
    .filter(({ name }) => !KEPT_TABLES.has(name));
  const now = new Date().toISOString();

  removeAgathaFiles(options.dataDir, options.backupDir);

  sqlite
    .transaction(() => {
      sqlite.run("PRAGMA defer_foreign_keys = ON");
      for (const { name } of tables) sqlite.run(`DELETE FROM "${name}"`);
      sqlite.run("DELETE FROM obligation_types WHERE is_system = 0");
      sqlite.run("UPDATE ledger_meta SET revision = revision + 1, updated_at = ?", [now]);
      sqlite.run("INSERT INTO settings (key, value_json, updated_at) VALUES (?, 'true', ?)", [
        EMPTIED_KEY,
        now,
      ]);
    })
    .immediate();
  sqlite.run("VACUUM");
  const checkpoint = sqlite.query<{ busy: number }, []>("PRAGMA wal_checkpoint(TRUNCATE)").get();
  if (checkpoint?.busy) {
    throw conflict("WIPE_INCOMPLETE", "Another program still holds the deleted data open");
  }
}
