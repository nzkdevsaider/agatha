import { describe, expect, test } from "bun:test";
import { type LiveSource, connectLiveUpdates } from "../../src/web/hooks/use-live-updates";

const RETRY_MS = 1;
const afterRetry = () => Bun.sleep(20);

class FakeSource extends EventTarget implements LiveSource {
  readyState = 0;
  closed = false;

  close() {
    this.closed = true;
  }

  emit(type: string, readyState = 1) {
    this.readyState = readyState;
    this.dispatchEvent(new Event(type));
  }
}

function setup(hidden = false) {
  const sources: FakeSource[] = [];
  const page = Object.assign(new EventTarget(), { hidden });
  let refreshes = 0;
  const disconnect = connectLiveUpdates({
    open: () => {
      const source = new FakeSource();
      sources.push(source);
      return source;
    },
    refresh: () => {
      refreshes += 1;
    },
    page,
    retryMs: RETRY_MS,
  });
  const setHidden = (next: boolean) => {
    page.hidden = next;
    page.dispatchEvent(new Event("visibilitychange"));
  };
  return { sources, disconnect, setHidden, refreshes: () => refreshes };
}

describe("connectLiveUpdates", () => {
  test("refreshes when the stream opens and on every change", () => {
    const { sources, refreshes } = setup();
    sources[0]?.emit("open");
    sources[0]?.emit("change");
    sources[0]?.emit("ping");
    expect(refreshes()).toBe(2);
  });

  test("reconnects only once the browser gives up", async () => {
    const { sources } = setup();
    sources[0]?.emit("error", 0);
    await afterRetry();
    expect(sources).toHaveLength(1);
    sources[0]?.emit("error", 2);
    await afterRetry();
    expect(sources).toHaveLength(2);
  });

  test("closes while the tab is hidden and reopens when it returns", () => {
    const { sources, setHidden } = setup(true);
    expect(sources).toHaveLength(0);
    setHidden(false);
    setHidden(true);
    expect(sources[0]?.closed).toBe(true);
    setHidden(false);
    expect(sources).toHaveLength(2);
  });

  test("stays closed after disconnecting", async () => {
    const { sources, disconnect, setHidden } = setup();
    sources[0]?.emit("error", 2);
    disconnect();
    setHidden(false);
    await afterRetry();
    expect(sources).toHaveLength(1);
    expect(sources[0]?.closed).toBe(true);
  });
});
