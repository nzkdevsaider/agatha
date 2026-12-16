import { CategoryNameSchema, SetTransactionCategoryInputSchema } from "../core/schemas";
import { type AgathaModule, moduleTool } from "./types";

const AI_ACTOR = "ai:agent";

export const categoriesModule: AgathaModule = {
  id: "categories",
  tools: ({ categoryService }) => [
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
  ],
};
