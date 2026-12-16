import { type AgathaModule, moduleTool } from "./types";

export const rulesModule: AgathaModule = {
  id: "rules",
  tools: ({ catalogService }) => [
    moduleTool("list_rules", "Returns the carryover rules.", {}, () => ({
      rules: catalogService.listCarryoverRules(),
    })),
  ],
};
