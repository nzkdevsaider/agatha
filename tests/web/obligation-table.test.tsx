import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { ObligationTable } from "../../src/web/components/organisms/obligations/ObligationTable";
import { I18nProvider } from "../../src/web/i18n";
import type { ObligationView } from "../../src/web/lib/api";
import { obligations } from "../../src/web/stories/fixtures";

const noop = () => {};

function render(status: ObligationView["status"]) {
  const obligation = { ...(obligations[0] as ObligationView), status, maxGraceDays: 5 };
  return renderToString(
    <I18nProvider initialLocale="en">
      <ObligationTable
        items={[obligation]}
        receipts={{}}
        uploadingId={null}
        onAttach={noop}
        onDetach={noop}
        onPay={noop}
        onAttachPaid={noop}
        onUndo={noop}
      />
    </I18nProvider>,
  );
}

describe("ObligationTable status and actions", () => {
  test("the normal state has no badge", () => {
    expect(render("Upcoming")).not.toContain('data-slot="badge"');
  });

  test.each(["Due", "GracePeriod"] as const)("%s warns instead of using the accent", (status) => {
    expect(render(status)).toContain('data-variant="warning"');
  });

  test("overdue stays destructive", () => {
    expect(render("Overdue")).toContain('data-variant="destructive"');
  });

  test("grace days show only on the day the payment is due", () => {
    expect(render("Due")).toContain("5 grace days");
    expect(render("Upcoming")).not.toContain("grace days");
    expect(render("Overdue")).not.toContain("grace days");
  });

  test("the row action is not a solid primary button", () => {
    expect(render("Due")).not.toMatch(/<button[^>]*class="[^"]*\sbg-primary\s/);
  });
});
