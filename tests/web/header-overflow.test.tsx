import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { CommandSearch } from "../../src/web/components/organisms/CommandSearch";
import { HeaderOverflowMenu } from "../../src/web/components/organisms/HeaderOverflowMenu";
import { LedgerHistoryDialog } from "../../src/web/components/organisms/LedgerHistoryDialog";
import { NotificationCenter } from "../../src/web/components/organisms/NotificationCenter";
import { I18nProvider } from "../../src/web/i18n";
import { HEADER_ACTION_IDS } from "../../src/web/lib/header-actions";

function render(unread: number) {
  return renderToString(
    <I18nProvider initialLocale="en">
      <HeaderOverflowMenu unread={unread} />
    </I18nProvider>,
  );
}

describe("HeaderOverflowMenu", () => {
  test("names the button and shows the unread count on it", () => {
    const html = render(16);
    expect(html).toContain('aria-label="More actions, 16 notifications"');
    expect(html).toMatch(/>16</);
  });

  test("shows no count when everything is read", () => {
    const html = render(0);
    expect(html).toContain('aria-label="More actions"');
    expect(html).not.toContain('data-slot="badge"');
  });
});

describe("header actions", () => {
  test("every control the overflow menu presses is in the header", () => {
    const noop = async () => {};
    const html = renderToString(
      <I18nProvider initialLocale="en">
        <CommandSearch modules={[]} onOpenMovement={noop} onOpenSetting={noop} />
        <NotificationCenter today="2026-12-27" onMutated={noop} />
        <LedgerHistoryDialog onChanged={noop} />
      </I18nProvider>,
    );
    for (const id of [
      HEADER_ACTION_IDS.search,
      HEADER_ACTION_IDS.notifications,
      HEADER_ACTION_IDS.history,
    ]) {
      expect(html).toContain(`id="${id}"`);
    }
  });
});
