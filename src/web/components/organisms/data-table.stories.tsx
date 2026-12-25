import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type DataTableFeatures, SortableHeader } from "./data-table";

interface ExpenseRow {
  id: string;
  name: string;
  category: string;
  amountCents: number;
}

const expenses: ExpenseRow[] = [
  { id: "e-1", name: "Rent", category: "Housing", amountCents: 95_000 },
  { id: "e-2", name: "Electricity (City Power)", category: "Utilities", amountCents: 7_845 },
  { id: "e-3", name: "Internet", category: "Utilities", amountCents: 4_999 },
  { id: "e-4", name: "Netflix", category: "Entertainment", amountCents: 1_599 },
  { id: "e-5", name: "Corner Market", category: "Groceries", amountCents: 4_210 },
  { id: "e-6", name: "Gym membership", category: "Health", amountCents: 4_500 },
];

const manyExpenses: ExpenseRow[] = Array.from({ length: 23 }, (_, index) => ({
  id: `m-${index}`,
  name: `Expense ${index + 1}`,
  category: ["Housing", "Utilities", "Groceries", "Health"][index % 4] as string,
  amountCents: 1_250 * (index + 1),
}));

const columns: ColumnDef<DataTableFeatures, ExpenseRow>[] = [
  {
    id: "name",
    accessorFn: (row) => row.name,
    header: ({ column }) => <SortableHeader column={column} label="Name" />,
    cell: ({ row }) => <span className="[overflow-wrap:anywhere]">{row.original.name}</span>,
  },
  {
    id: "category",
    accessorFn: (row) => row.category,
    header: ({ column }) => <SortableHeader column={column} label="Category" />,
  },
  {
    id: "amount",
    accessorFn: (row) => row.amountCents,
    header: ({ column }) => <SortableHeader column={column} label="Amount" align="end" />,
    cell: ({ row }) => (
      <span className="tabular-nums">${(row.original.amountCents / 100).toFixed(2)}</span>
    ),
    meta: { className: "text-right" },
  },
];

const meta = {
  title: "Organisms/DataTable",
  component: DataTable<ExpenseRow>,
  parameters: { layout: "padded" },
  args: {
    columns,
    data: expenses,
    getRowId: (row) => row.id,
    empty: <p className="p-6 text-center text-muted-foreground text-sm">No expenses yet</p>,
  },
} satisfies Meta<typeof DataTable<ExpenseRow>>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const SortedByAmountDescending: Story = {
  args: { initialSorting: [{ id: "amount", desc: true }] },
};

export const Paginated: Story = {
  args: { data: manyExpenses, pageSize: 5 },
};

export const WithFooter: Story = {
  args: {
    footer: (
      <span>
        Total ${(expenses.reduce((sum, row) => sum + row.amountCents, 0) / 100).toFixed(2)}
      </span>
    ),
  },
};

export const Empty: Story = {
  args: { data: [] },
};

export const LongNamesAndLargeAmounts: Story = {
  args: {
    data: [
      {
        id: "l-1",
        name: "Quarterly property management association fee including special assessment for roof repairs",
        category: "Housing",
        amountCents: 98_765_432_10,
      },
      { id: "l-2", name: "Coffee", category: "Groceries", amountCents: 1 },
    ],
  },
};
