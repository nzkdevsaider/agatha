import { describe, expect, test } from "bun:test";
import { morphFrames } from "../../src/web/lib/dialog-morph";

const popup = { left: 100, top: 100, width: 400, height: 300 };

describe("morphFrames", () => {
  test("starts clipped to the origin, centered on it", () => {
    const { from, to } = morphFrames(
      { left: 280, top: 230, width: 40, height: 40 },
      popup,
      9999,
      14,
    );
    expect(from.transform).toBe("translate(0px, 0px)");
    expect(from.clipPath).toBe("inset(130px 180px round 20px)");
    expect(to.clipPath).toBe("inset(-1px round 15px)");
  });

  test("travels from an origin away from the popup center", () => {
    const { from, to } = morphFrames({ left: 0, top: 0, width: 100, height: 44 }, popup, 10, 14);
    expect(from.transform).toBe("translate(-250px, -228px)");
    expect(from.clipPath).toBe("inset(128px 150px round 10px)");
    expect(to.transform).toBe("translate(0px, 0px)");
  });

  test("never insets below zero when the origin is larger than the popup", () => {
    const { from } = morphFrames({ left: 0, top: 0, width: 800, height: 40 }, popup, 0, 14);
    expect(from.clipPath).toBe("inset(130px 0px round 0px)");
  });
});
