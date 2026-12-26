import type { Hono } from "hono";
import { streamSSE } from "hono/streaming";

const POLL_MS = 250;
const PING_MS = 5_000;

export class ChangeFeed {
  private seenVersion: number | undefined;
  private revision = 0;

  constructor(private readonly dataVersion: () => number) {}

  current(): number {
    const version = this.dataVersion();
    if (version !== this.seenVersion) {
      this.seenVersion = version;
      this.revision += 1;
    }
    return this.revision;
  }

  writeSilently(write: () => void): void {
    this.current();
    write();
    this.seenVersion = this.dataVersion();
  }
}

export function registerChangeStream(app: Hono, feed: ChangeFeed) {
  app.get("/api/events", (c) =>
    streamSSE(c, async (stream) => {
      let announced = feed.current();
      let quietMs = PING_MS;
      while (!stream.aborted) {
        const revision = feed.current();
        if (revision !== announced) {
          announced = revision;
          quietMs = 0;
          await stream.writeSSE({ event: "change", data: String(revision) });
        } else if (quietMs >= PING_MS) {
          quietMs = 0;
          await stream.writeSSE({ event: "ping", data: "" });
        }
        await stream.sleep(POLL_MS);
        quietMs += POLL_MS;
      }
    }),
  );
}
