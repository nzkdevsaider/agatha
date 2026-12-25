import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { AppSidebar } from "../../src/web/components/organisms/AppSidebar";
import { SidebarProvider } from "../../src/web/components/ui/sidebar";
import { I18nProvider } from "../../src/web/i18n";
import type { TransactionRowView } from "../../src/web/lib/api";

const movement = (
  id: string,
  description: string,
  amountCents: number,
  type: TransactionRowView["type"],
): TransactionRowView => ({
  id,
  accountId: "acc-checking",
  type,
  amountCents,
  category: "Groceries",
  description,
  occurredOn: "2026-12-18",
  postedOn: "2026-12-18",
  payCycleId: "2026-12-Q15",
  transferGroupId: null,
  receiptId: null,
  obligationTypeId: null,
  cardId: null,
  subscriptionId: null,
  createdAt: "2026-12-18T15:00:00.000Z",
});

function render(recentMovements: TransactionRowView[]) {
  return renderToString(
    <I18nProvider initialLocale="en">
      <SidebarProvider>
        <AppSidebar
          modules={[]}
          activeId="dashboard"
          recentMovements={recentMovements}
          aiStatus={null}
          onNewMovement={() => {}}
          onOpenMovement={() => {}}
          onOpenChat={() => {}}
          onOpenSettings={() => {}}
        />
      </SidebarProvider>
    </I18nProvider>,
  );
}

describe("AppSidebar recent movements", () => {
  test("shows how much each movement was, signed and colored by direction", () => {
    const html = render([
      movement("tx-1", "Corner Market groceries", -4083, "RealExpense"),
      movement("tx-2", "Salary Q15", 137717, "Income"),
    ]);
    expect(html).toContain("Corner Market groceries");
    expect(html).toMatch(/class="[^"]*text-danger[^"]*"[^>]*>-\$40\.83</);
    expect(html).toMatch(/class="[^"]*text-positive[^"]*"[^>]*>\$1,377\.17</);
  });
});
