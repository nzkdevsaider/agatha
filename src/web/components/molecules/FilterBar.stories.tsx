import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, screen, waitFor } from "storybook/test";
import { FilterBar } from "./FilterBar";
import { FilterSelect } from "./FilterSelect";

function Example() {
  const [query, setQuery] = useState("");
  const [account, setAccount] = useState<string | null>("checking");
  return (
    <FilterBar
      search={{ label: "Search", placeholder: "Description", value: query, onChange: setQuery }}
      activeCount={account ? 1 : 0}
      onClear={() => setAccount(null)}
    >
      <FilterSelect
        id="story-account"
        label="Account"
        value={account}
        onChange={setAccount}
        items={[
          { value: null, label: "All accounts" },
          { value: "checking", label: "Sample checking" },
        ]}
      />
    </FilterBar>
  );
}

const meta = {
  title: "Molecules/FilterBar",
  component: FilterBar,
  parameters: { layout: "padded" },
  render: () => <Example />,
  args: {
    search: { label: "Search", placeholder: "Description", value: "", onChange: () => {} },
    activeCount: 0,
    onClear: () => {},
    children: null,
  },
} satisfies Meta<typeof FilterBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithActiveFilter: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /1$/ }));
    const field = await screen.findByRole("combobox");
    await waitFor(() => expect(field).toBeVisible());
    await userEvent.click(field);
    await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("combobox")).not.toBeInTheDocument());
    await userEvent.click(canvas.getAllByRole("button")[1] as HTMLElement);
    await waitFor(() => expect(canvas.getAllByRole("button")).toHaveLength(1));
  },
};
