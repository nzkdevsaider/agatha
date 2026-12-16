import crypto from "node:crypto";
import { z } from "zod";
import {
  CategoryAssignmentSchema,
  CategoryNameSchema,
  CategoryRenameSchema,
  SetTransactionCategoryInputSchema,
} from "../core/schemas";
import { type AgathaModule, moduleTool } from "./types";

const AI_ACTOR = "ai:agent";

export const categoriesModule: AgathaModule = {
  id: "categories",
  tools: ({ categoryService, proposalService }) => [
    moduleTool(
      "list_categories",
      "Returns the category catalog with how many transactions use each one. Check it before assigning a category so you reuse an existing name.",
      {},
      () => ({ categories: categoryService.list() }),
    ),
    moduleTool(
      "create_category",
      "Creates a category by name. If a category with that name (ignoring case) already exists it is returned instead, with created=false.",
      { name: CategoryNameSchema },
      ({ name }) => categoryService.create(name, AI_ACTOR),
    ),
    moduleTool(
      "set_transaction_category",
      "Assigns a category to an existing transaction (both legs of a transfer). Creates the category when it does not exist yet. Changes only the category label, never amounts, accounts or dates.",
      SetTransactionCategoryInputSchema.shape,
      ({ transactionId, category }) =>
        categoryService.setTransactionCategory(transactionId, category, AI_ACTOR),
    ),
    moduleTool(
      "propose_category_changes",
      "Stages ONE proposal with every category change for the user to approve: renames of existing categories (by categoryId, keeps all their movements; renaming into an existing name merges them and deletes the old category) and category assignments for transactions (new names are created on approval). Put all changes of the request in a single call. Nothing changes until the user approves.",
      {
        summary: z.string().trim().min(1).max(240),
        renames: z.array(CategoryRenameSchema).max(100).default([]),
        assignments: z.array(CategoryAssignmentSchema).max(500).default([]),
      },
      ({ summary, renames, assignments }) => {
        const { proposal } = proposalService.createProposal({
          idempotencyKey: `cat-${crypto.randomUUID()}`,
          source: "ai",
          modelId: "agent",
          summary,
          payload: { action: "update_categories", data: { renames, assignments } },
        });
        return { stagedProposalId: proposal.id, summary, status: proposal.status };
      },
    ),
  ],
};
