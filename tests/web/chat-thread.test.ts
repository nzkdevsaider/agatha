import { describe, expect, test } from "bun:test";
import {
  type ChatMsg,
  mergeArchivedConversations,
  recentTurns,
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
