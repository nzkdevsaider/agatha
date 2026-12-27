import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { type CycleObligation, CycleStatus } from "../../src/web/components/molecules/CycleStatus";
import { I18nProvider } from "../../src/web/i18n";

const obligations: CycleObligation[] = [
  {
    id: "ob-gym",
    name: "Smart Fit Gym",
    dueDate: "2026-12-20",
    expectedCents: 2888,
    transactionId: null,
    status: "Upcoming",
  },
  {
    id: "ob-internet",
    name: "Internet",
    dueDate: "2026-12-18",
    expectedCents: 1396,
    transactionId: "tx-internet",
    status: "PaidUnverified",
  },
];

function render({
  remainingDays = 11,
  locale = "en",
  movementCounts = { "2026-12-18": 3 },
}: {
  remainingDays?: number;
  locale?: "en" | "es";
  movementCounts?: Record<string, number> | null;
} = {}) {
  return renderToString(
    <I18nProvider initialLocale={locale}>
      <CycleStatus
        payCycleId="2026-12-Q15"
        startDate="2026-12-15"
        totalDays={15}
        remainingDays={remainingDays}
        obligations={obligations}
        movementCounts={movementCounts}
      />
    </I18nProvider>,
  );
}

function count(html: string, fragment: string) {
  return html.split(fragment).length - 1;
}

function dayLabel(html: string, day: string) {
  const link = html.indexOf(`href="#/movements?from=${day}&amp;to=${day}"`);
  const tag = html.slice(html.lastIndexOf("<a", link), html.indexOf(">", link));
  return /aria-label="([^"]*)"/.exec(tag)?.[1] ?? "";
}

describe("CycleStatus", () => {
  test("names the cycle, month, current day and days left on the day strip", () => {
    const html = render();
    expect(html).toContain('aria-label="Q15 cycle, December 2026, day 5 of 15. 11 days left"');
    expect(html).toContain("Q15");
  });

  test("writes the days left in words next to the strip", () => {
    expect(render()).toMatch(/>\s*11 days left\s*</);
  });

  test("draws one tick per day with past, today and upcoming days", () => {
    const html = render();
    expect(count(html, 'data-day="past"')).toBe(4);
    expect(count(html, 'data-day="today"')).toBe(1);
    expect(count(html, 'data-day="upcoming"')).toBe(10);
  });

  test("marks the last day of the cycle as today with nothing upcoming", () => {
    const html = render({ remainingDays: 1 });
    expect(count(html, 'data-day="past"')).toBe(14);
    expect(count(html, 'data-day="today"')).toBe(1);
    expect(count(html, 'data-day="upcoming"')).toBe(0);
    expect(dayLabel(html, "2026-12-29")).toContain("1 day left");
  });

  test("highlights the days with an obligation, paid or still due", () => {
    const html = render();
    expect(count(html, 'data-obligation="paid"')).toBe(1);
    expect(count(html, 'data-obligation="due"')).toBe(1);
  });

  test("links every day to its movements and describes what happened", () => {
    const html = render();
    const paidDay = dayLabel(html, "2026-12-18");
    expect(paidDay).toContain("Dec 18");
    expect(paidDay).toContain("3 movements");
    expect(paidDay).toContain("Paid: Internet ($13.96)");
    expect(dayLabel(html, "2026-12-19")).toContain("11 days left");
    expect(dayLabel(html, "2026-12-17")).toContain("No movements");
    const dueDay = dayLabel(html, "2026-12-20");
    expect(dueDay).toContain("Due: Smart Fit Gym ($28.88)");
    expect(dueDay).not.toContain("movement");
  });

  test("leaves movements out when they could not be counted", () => {
    const html = render({ movementCounts: null });
    expect(dayLabel(html, "2026-12-18")).not.toContain("movement");
    expect(dayLabel(html, "2026-12-17")).not.toContain("movement");
  });

  test("formats the month and the days left in the active locale", () => {
    const html = render({ locale: "es" });
    expect(html).toContain("diciembre de 2026");
    expect(html).toContain("Quedan 11 días");
    expect(dayLabel(html, "2026-12-18")).toContain("Pagado: Internet ($13.96)");
  });
});
