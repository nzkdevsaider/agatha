import { describe, expect, test } from "bun:test";
import { withViewTransition } from "../../src/web/lib/view-transition";

function fakeDocument() {
  const calls: string[] = [];
  return {
    calls,
    doc: {
      startViewTransition(update: () => void) {
        calls.push("start");
        update();
        return { finished: Promise.resolve() };
      },
    },
  };
}

describe("withViewTransition", () => {
  test("runs the update inside a view transition when supported", async () => {
    const { calls, doc } = fakeDocument();
    await withViewTransition(() => calls.push("update"), { doc, reducedMotion: false });
    expect(calls).toEqual(["start", "update"]);
  });

  test("runs the update directly when the user prefers reduced motion", async () => {
    const { calls, doc } = fakeDocument();
    await withViewTransition(() => calls.push("update"), { doc, reducedMotion: true });
    expect(calls).toEqual(["update"]);
  });

  test("runs the update directly when the browser lacks view transitions", async () => {
    const calls: string[] = [];
    await withViewTransition(() => calls.push("update"), { doc: {}, reducedMotion: false });
    expect(calls).toEqual(["update"]);
  });
});
