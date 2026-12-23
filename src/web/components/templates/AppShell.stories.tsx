import { CycleStatus } from "@/components/molecules/CycleStatus";
import { AppSidebar } from "@/components/organisms/AppSidebar";
import { CommandSearch } from "@/components/organisms/CommandSearch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { webModules } from "@/modules/registry";
import { catalogMocks } from "@/stories/fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { AppShell } from "./AppShell";

const sidebarFor = (activeId: string) => (
  <AppSidebar
    modules={webModules}
    activeId={activeId}
    badges={{ obligations: 2 }}
    recentMovements={[]}
    aiStatus="Ollama (local) · gemma4"
    onNewMovement={fn()}
    onOpenMovement={fn()}
    onOpenChat={fn()}
    onOpenSettings={fn()}
  />
);

const meta = {
  title: "Templates/AppShell",
  component: AppShell,
  parameters: { layout: "fullscreen", api: catalogMocks },
  args: {
    sidebar: sidebarFor("dashboard"),
    activeId: "dashboard",
    routeTitle: "Dashboard",
    headerStatus: (
      <CycleStatus
        payCycleId="2026-12-Q30"
        startDate="2026-12-30"
        totalDays={16}
        remainingDays={12}
        obligations={[]}
        movementCounts={{ "2026-12-30": 4, "2027-01-01": 2 }}
      />
    ),
    headerActions: (
      <CommandSearch modules={webModules} onOpenMovement={fn()} onOpenSetting={fn()} />
    ),
    onSkipToContent: fn(),
    children: (
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Free cash</CardTitle>
          </CardHeader>
          <CardContent className="font-semibold text-3xl tabular-nums">$1,204.50</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Daily allowance</CardTitle>
          </CardHeader>
          <CardContent className="font-semibold text-3xl tabular-nums">$100.37</CardContent>
        </Card>
      </div>
    ),
  },
} satisfies Meta<typeof AppShell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    const [wordmark] = canvas.getAllByRole("img", { name: "Agatha" });
    await expect(wordmark?.getBoundingClientRect().height).toBe(28);
  },
};

export const WithError: Story = {
  args: { error: "The server could not be reached. Showing the last known data." },
};

export const ChildRouteActive: Story = {
  args: { sidebar: sidebarFor("banks"), activeId: "banks", routeTitle: "Banks" },
};
