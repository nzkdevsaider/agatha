import { describe, expect, test } from "bun:test";
import { toolLabelKeys } from "../../src/web/components/organisms/agatha-chat/tool-labels";

describe("chat tool labels", () => {
  test("groups tools that mean the same and falls back for unknown ones", () => {
    expect(toolLabelKeys(["list_accounts", "get_cycle_summary", "brand_new_tool"])).toEqual([
      "ai.tool.balances",
      "ai.tool.other",
    ]);
    expect(toolLabelKeys(undefined)).toEqual([]);
  });
});
