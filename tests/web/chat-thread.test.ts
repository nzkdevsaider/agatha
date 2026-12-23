import { describe, expect, test } from "bun:test";
import {
  type ChatMsg,
  markFailed,
  mergeArchivedConversations,
  recentTurns,
  requeue,
} from "../../src/web/components/organisms/agatha-chat/thread";

function msg(id: string, role: ChatMsg["role"]): ChatMsg {
  return { id, role, content: id, sentAt: "2026-12-16T12:00:00.000Z" };
}

describe("chat thread", () => {
  test("recentTurns keeps only the last N user turns with their replies", () => {
    const messages = [
      msg("u1", "user"),
      msg("a1", "assistant"),
      msg("u2", "user"),
      msg("u3", "user"),
      msg("a3", "assistant"),
      msg("u4", "user"),
    ];

    expect(recentTurns(messages, 2).map((m) => m.id)).toEqual(["u3", "a3", "u4"]);
    expect(recentTurns(messages, 10).map((m) => m.id)).toEqual(messages.map((m) => m.id));
  });

  test("recentTurns never starts the context with an assistant reply", () => {
    const messages = [msg("a0", "assistant"), msg("u1", "user"), msg("a1", "assistant")];

    expect(recentTurns(messages, 10).map((m) => m.id)).toEqual(["u1", "a1"]);
  });

  test("mergeArchivedConversations puts archived conversations oldest first before the current one", () => {
    const archive = [
      { id: "c2", startedAt: "2026-12-15", messages: [msg("u2", "user")] },
      { id: "c1", startedAt: "2026-12-14", messages: [msg("u1", "user"), msg("a1", "assistant")] },
    ];

    expect(mergeArchivedConversations(archive, [msg("u3", "user")]).map((m) => m.id)).toEqual([
      "u1",
      "a1",
      "u2",
      "u3",
    ]);
  });
});

describe("failed messages", () => {
  test("markFailed flags only the given message", () => {
    const result = markFailed([msg("u1", "user"), msg("u2", "user")], "u2", "stopped");

    expect(result.map((m) => m.failed)).toEqual([undefined, "stopped"]);
  });

  test("requeue moves the failed message to the end without duplicating it", () => {
    const messages = markFailed([msg("u1", "user"), msg("u2", "user")], "u1", "error");

    const result = requeue(messages, "u1", "2026-12-17T12:00:00.000Z");

    expect(result?.map((m) => m.id)).toEqual(["u2", "u1"]);
    expect(result?.at(-1)).toEqual({ ...msg("u1", "user"), sentAt: "2026-12-17T12:00:00.000Z" });
  });

  test("requeue ignores messages that did not fail", () => {
    expect(requeue([msg("u1", "user")], "u1", "2026-12-17T12:00:00.000Z")).toBeNull();
  });

  test("recentTurns leaves failed messages out of the model context", () => {
    const messages = markFailed(
      [msg("u1", "user"), msg("u2", "user"), msg("a2", "assistant")],
      "u1",
      "error",
    );

    expect(recentTurns(messages, 10).map((m) => m.id)).toEqual(["u2", "a2"]);
  });
});
