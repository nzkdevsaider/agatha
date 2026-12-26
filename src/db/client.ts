import { Database } from "bun:sqlite";
import fs from "node:fs";
import path from "node:path";
import { type BunSQLiteDatabase, drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";

export interface AgathaDbHandle {
  sqlite: Database;
  db: BunSQLiteDatabase<typeof schema>;
  dbPath: string;
  dataVersion: () => number;
  close: () => void;
}

export function runSqlMigrations(sqlite: Database, migrationsDir: string): string[] {
  sqlite.run(`
    CREATE TABLE IF NOT EXISTS _agatha_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `);

  if (!fs.existsSync(migrationsDir)) {
    return [];
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const appliedRows = sqlite
    .query<{ filename: string }, []>("SELECT filename FROM _agatha_migrations")
    .all();
  const applied = new Set(appliedRows.map((r) => r.filename));
  const newlyApplied: string[] = [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    const tx = sqlite.transaction(() => {
      sqlite.run(sql);
      sqlite
        .query("INSERT INTO _agatha_migrations (filename, applied_at) VALUES (?, ?)")
        .run(file, new Date().toISOString());
    });
    tx();
    newlyApplied.push(file);
  }

  // Ensure singleton ledger_meta row exists
  sqlite
    .query("INSERT OR IGNORE INTO ledger_meta (id, revision, updated_at) VALUES (1, 0, ?)")
    .run(new Date().toISOString());

  return newlyApplied;
}

export function runIntegrityCheck(sqlite: Database): { ok: boolean; result: string } {
  const row = sqlite.query<{ integrity_check: string }, []>("PRAGMA integrity_check").get();
  const result = row?.integrity_check ?? "unknown";
  return { ok: result === "ok", result };
}

export function openAgathaDb(options?: {
  dbPath?: string;
  migrationsDir?: string;
}): AgathaDbHandle {
  const dataDir = process.env.AGATHA_DATA_DIR || "./data";
  const dbPath = options?.dbPath ?? process.env.AGATHA_DB_PATH ?? path.join(dataDir, "agatha.db");
  const migrationsDir = options?.migrationsDir ?? path.resolve(process.cwd(), "drizzle");

  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const sqlite = new Database(dbPath, { create: true });
  sqlite.run("PRAGMA journal_mode = WAL");
  sqlite.run("PRAGMA foreign_keys = ON");
  sqlite.run("PRAGMA busy_timeout = 5000");

  runSqlMigrations(sqlite, migrationsDir);

  const db = drizzle(sqlite, { schema });
  let watcher: Database | undefined;
  return {
    sqlite,
    db,
    dbPath,
    dataVersion: () => {
      watcher ??= new Database(dbPath, { readonly: true });
      const row = watcher.query<{ data_version: number }, []>("PRAGMA data_version").get();
      return row?.data_version ?? 0;
    },
    close: () => {
      watcher?.close(false);
      watcher = undefined;
      try {
        sqlite.run("PRAGMA wal_checkpoint(TRUNCATE)");
      } catch {
        // ignore if already closed or read-only
      }
      sqlite.close(false);
    },
  };
}
