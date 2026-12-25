import { describe, expect, test } from "bun:test";
import { createLatestLoader } from "../../src/web/hooks/use-resource";

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function setup() {
  const data: string[] = [];
  const errors: unknown[] = [];
  const load = createLatestLoader<string>(
    (value) => data.push(value),
    (error) => errors.push(error),
  );
  return { data, errors, load };
}

describe("createLatestLoader", () => {
  test("delivers data and, on the next call, the error", async () => {
    const { data, errors, load } = setup();
    await load(async () => "first");
    await load(async () => {
      throw new Error("down");
    });
    expect(data).toEqual(["first"]);
    expect(errors).toHaveLength(1);
  });

  test("ignores a response or failure older than the latest request", async () => {
    const { data, errors, load } = setup();
    const slow = deferred<string>();
    const broken = deferred<string>();
    const pending = [load(() => slow.promise), load(() => broken.promise)];
    await load(async () => "newest");
    slow.resolve("stale");
    broken.reject(new Error("stale"));
    await Promise.all(pending);
    expect(data).toEqual(["newest"]);
    expect(errors).toHaveLength(0);
  });
});
