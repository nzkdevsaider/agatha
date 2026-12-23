export const CATEGORY_GROUPS = [
  { id: "home", categories: ["housing", "utilities", "internet"] },
  { id: "daily", categories: ["groceries", "diningOut", "transport", "fuel"] },
  {
    id: "life",
    categories: [
      "health",
      "gym",
      "education",
      "subscriptions",
      "entertainment",
      "shopping",
      "pets",
      "travel",
    ],
  },
] as const;
