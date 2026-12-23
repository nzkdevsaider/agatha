import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus } from "lucide-react";
import { expect } from "storybook/test";

function Controls() {
  return (
    <div className="flex w-72 flex-col items-start gap-3">
      <Button>Save</Button>
      <Button size="sm">Small</Button>
      <Button size="lg">Large</Button>
      <Button size="icon" aria-label="Add">
        <Plus />
      </Button>
      <Input aria-label="Name" placeholder="Name" />
      <InputGroup>
        <InputGroupInput aria-label="Search" placeholder="Search" />
      </InputGroup>
      <Select defaultValue="Q15">
        <SelectTrigger aria-label="Cycle" className="w-full">
          Q15
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="Q15">Q15</SelectItem>
          <SelectItem value="Q30">Q30</SelectItem>
        </SelectContent>
      </Select>
      <Toggle variant="outline">Monthly</Toggle>
      <Checkbox aria-label="Paid" />
    </div>
  );
}

const meta = {
  component: Controls,
  parameters: {
    viewport: {
      options: {
        phone: { name: "Phone", styles: { width: "390px", height: "844px" } },
        desktop: { name: "Desktop", styles: { width: "1280px", height: "860px" } },
      },
    },
  },
} satisfies Meta<typeof Controls>;

export default meta;

type Story = StoryObj<typeof meta>;

function heights(canvas: Parameters<NonNullable<Story["play"]>>[0]["canvas"]) {
  const height = (element: HTMLElement) => element.getBoundingClientRect().height;
  return {
    button: height(canvas.getByRole("button", { name: "Save" })),
    small: height(canvas.getByRole("button", { name: "Small" })),
    large: height(canvas.getByRole("button", { name: "Large" })),
    icon: height(canvas.getByRole("button", { name: "Add" })),
    input: height(canvas.getByRole("textbox", { name: "Name" })),
    group: height(canvas.getByRole("textbox", { name: "Search" }).parentElement as HTMLElement),
    select: height(canvas.getByRole("combobox", { name: "Cycle" })),
    toggle: height(canvas.getByRole("button", { name: "Monthly" })),
    checkbox: height(canvas.getByRole("checkbox", { name: "Paid" })),
  };
}

export const Phone: Story = {
  globals: { viewport: { value: "phone" } },
  play: async ({ canvas }) => {
    await expect(heights(canvas)).toEqual({
      button: 44,
      small: 40,
      large: 48,
      icon: 44,
      input: 44,
      group: 44,
      select: 44,
      toggle: 44,
      checkbox: 20,
    });
  },
};

export const Desktop: Story = {
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvas }) => {
    await expect(heights(canvas)).toEqual({
      button: 40,
      small: 32,
      large: 44,
      icon: 40,
      input: 40,
      group: 40,
      select: 40,
      toggle: 40,
      checkbox: 18,
    });
  },
};
