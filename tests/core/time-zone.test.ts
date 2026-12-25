import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { formatCivilDate } from "../../src/core/calendar";
import { deliveryInstant } from "../../src/core/notifications";

describe("device time zone", () => {
  const previous = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = "Asia/Tokyo";
  });
  afterAll(() => {
    process.env.TZ = previous ?? "Etc/UTC";
  });

  test("civil dates follow the device time zone", () => {
    expect(formatCivilDate(new Date("2026-12-15T20:30:00Z"))).toBe("2026-12-16");
  });

  test("notifications are delivered at 08:00 local time", () => {
    expect(deliveryInstant("2026-12-16")).toBe("2026-12-15T23:00:00.000Z");
  });
});
