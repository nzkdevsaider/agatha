import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { type AgathaDbHandle, openAgathaDb } from "../../src/db/client";
import { isEmptied } from "../../src/db/emptied";
import { DEFAULT_SEED_CONFIG, seedAgathaDb } from "../../src/db/seed";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

describe("first boot", () => {
  let env: TestEnv;
  let fresh: AgathaDbHandle;
  let dataDir: string;
  const previous = process.env.AGATHA_DATA_DIR;
  const count = (handle: AgathaDbHandle, table: string) =>
    handle.sqlite.query<{ total: number }, []>(`SELECT count(*) AS total FROM ${table}`).get()
      ?.total;

  beforeEach(() => {
    env = createTestEnv();
    dataDir = path.join(env.tempDir, "fresh");
    fs.mkdirSync(dataDir);
    process.env.AGATHA_DATA_DIR = dataDir;
    fresh = openAgathaDb({
      dbPath: path.join(dataDir, "agatha.db"),
      migrationsDir: path.resolve(process.cwd(), "drizzle"),
    });
  });

  afterEach(() => {
    fresh.close();
    process.env.AGATHA_DATA_DIR = previous ?? "";
    env.cleanup();
  });

  test("a new installation starts empty", () => {
    seedAgathaDb(fresh);
    seedAgathaDb(fresh);
    expect(isEmptied(fresh)).toBe(true);
    for (const table of ["accounts", "banks", "recurring_templates", "carryover_rules"]) {
      expect([table, count(fresh, table)]).toEqual([table, 0]);
    }
    expect(count(fresh, "obligation_types")).toBe(4);
  });

  test("seed.config.json is still loaded", () => {
    fs.writeFileSync(path.join(dataDir, "seed.config.json"), JSON.stringify(DEFAULT_SEED_CONFIG));
    seedAgathaDb(fresh);
    expect(isEmptied(fresh)).toBe(false);
    expect(count(fresh, "accounts")).toBe(3);
  });

  test("a database with accounts is not marked empty", () => {
    seedAgathaDb(env.handle);
    expect(isEmptied(env.handle)).toBe(false);
    expect(count(env.handle, "accounts")).toBe(3);
  });
});
