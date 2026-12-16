import { afterEach, describe, expect, test } from "bun:test";
import { agathaModules, createModuleTools } from "../../src/modules/registry";
import { AuditService } from "../../src/services/audit-service";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

let env: TestEnv | undefined;

afterEach(() => {
  env?.cleanup();
  env = undefined;
});

describe("module registry", () => {
  test("every module declares at least one MCP tool", () => {
    env = createTestEnv();
    const deps = { ...env, auditService: new AuditService(env.handle, env.ledgerService) };
    for (const module of agathaModules) {
      expect({ id: module.id, tools: module.tools(deps).length > 0 }).toEqual({
        id: module.id,
        tools: true,
      });
    }
  });

  test("tool names are unique across modules", () => {
    env = createTestEnv();
    const deps = { ...env, auditService: new AuditService(env.handle, env.ledgerService) };
    const names = createModuleTools(deps).map((tool) => tool.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
