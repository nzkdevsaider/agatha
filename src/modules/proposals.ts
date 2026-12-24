import { z } from "zod";
import { buildProposalNotifications } from "../core/notifications";
import { type AgathaModule, moduleTool } from "./types";

export const proposalsModule: AgathaModule = {
  id: "proposals",
  notifications: ({ proposalService, catalogService }) => ({
    plan: () => {
      const names = new Map(catalogService.listAccounts().map((item) => [item.id, item.name]));
      return buildProposalNotifications(
        proposalService.listProposals("pending"),
        (id) => names.get(id) ?? id,
      );
    },
    actions: {
      approve: ({ entityId }, { expectedRevision }) =>
        proposalService.approveProposal(entityId, { expectedRevision }),
      reject: ({ entityId }) => proposalService.rejectProposal(entityId),
    },
  }),
  tools: ({ proposalService }) => [
    moduleTool(
      "list_proposals",
      "Returns staged proposals, newest first, with their status (pending, approved, rejected, superseded). Superseded means what the proposal changes was modified after it was staged (another proposal or the user changed it), so it can no longer be approved: stage a new one from the current data if the change is still wanted. Use it to check whether the user approved a proposal.",
      {
        status: z.enum(["pending", "approved", "rejected", "superseded"]).optional(),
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
