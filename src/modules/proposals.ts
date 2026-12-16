import { z } from "zod";
import { buildProposalNotifications } from "../core/notifications";
import { type AgathaModule, moduleTool } from "./types";

export const proposalsModule: AgathaModule = {
  id: "proposals",
  notifications:
    ({ proposalService }) =>
    () =>
      buildProposalNotifications(proposalService.listProposals("pending", 50)),
  tools: ({ proposalService }) => [
    moduleTool(
      "list_proposals",
      "Returns staged proposals, newest first, with their status (pending, approved, rejected). Use it to check whether the user approved a proposal.",
      {
        status: z.enum(["pending", "approved", "rejected"]).optional(),
        limit: z.number().int().min(1).max(50).default(20),
      },
      ({ status, limit }) => ({
        proposals: proposalService
          .listProposals(status, limit)
          .map(({ payloadJson, ...proposal }) => proposal),
      }),
    ),
  ],
};
