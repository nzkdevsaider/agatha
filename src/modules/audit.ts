import { z } from "zod";
import { type AgathaModule, moduleTool } from "./types";

export const auditModule: AgathaModule = {
  id: "audit",
  tools: ({ auditService }) => [
    moduleTool(
      "list_audit_events",
      "Returns audit log events, newest first. Filter by actor prefix (user:, ai:, system:), outcome (ok, error) or action prefix.",
      {
        actorPrefix: z.string().max(64).optional(),
        outcome: z.enum(["ok", "error"]).optional(),
        actionPrefix: z.string().max(64).optional(),
        limit: z.number().int().min(1).max(50).default(20),
      },
      (filter) => {
        const { items, total } = auditService.query(filter);
        return {
          total,
          events: items.map(({ detailsJson, ...event }) => event),
        };
      },
    ),
  ],
};
