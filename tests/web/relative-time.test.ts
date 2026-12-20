import { describe, expect, test } from "bun:test";
import { formatRelativeTime } from "../../src/web/lib/utils";

const NOW = new Date("2026-12-19T20:00:00Z");

describe("formatRelativeTime", () => {
  test("says now for instants under a minute ago", () => {
    expect(formatRelativeTime("2026-12-19T19:59:30Z", "es", NOW)).toBe("ahora");
    expect(formatRelativeTime("2026-12-19T19:59:30Z", "en", NOW)).toBe("now");
  });

  test("counts minutes, hours and days", () => {
    expect(formatRelativeTime("2026-12-19T19:48:00Z", "es", NOW)).toBe("hace 12 minutos");
    expect(formatRelativeTime("2026-12-19T19:00:00Z", "es", NOW)).toBe("hace 1 hora");
    expect(formatRelativeTime("2026-12-16T20:00:00Z", "es", NOW)).toBe("hace 3 días");
    expect(formatRelativeTime("2026-12-16T20:00:00Z", "en", NOW)).toBe("3 days ago");
  });

  test("shows the Panama civil date from a week on", () => {
    expect(formatRelativeTime("2026-12-12T15:00:00Z", "es", NOW)).toBe("12/12/2026");
    expect(formatRelativeTime("2026-12-02T03:00:00Z", "en", NOW)).toBe("12/1/2026");
  });
});
