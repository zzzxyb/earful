import { describe, expect, test } from "bun:test";
import { parseCodexNotify } from "../src/adapters/codex.ts";

describe("parseCodexNotify", () => {
  test("parses an agent-turn-complete payload", () => {
    const raw = JSON.stringify({
      type: "agent-turn-complete",
      "thread-id": "thread-1",
      "turn-id": "turn-1",
      "input-messages": ["先问了一个小问题", "那缓存为什么会失效？"],
      "last-assistant-message": "因为过期时间设置错了。",
    });
    expect(parseCodexNotify(raw)).toEqual({
      question: "那缓存为什么会失效？",
      answer: "因为过期时间设置错了。",
      source: "codex",
      sessionId: "thread-1",
    });
  });

  test("ignores other event types", () => {
    const raw = JSON.stringify({ type: "session-started", "last-assistant-message": "hi" });
    expect(parseCodexNotify(raw)).toBeNull();
  });

  test("requires an assistant message", () => {
    expect(parseCodexNotify(JSON.stringify({ type: "agent-turn-complete", "input-messages": ["q"] }))).toBeNull();
    expect(parseCodexNotify("not json")).toBeNull();
  });

  test("accepts missing type and object messages", () => {
    const raw = JSON.stringify({
      "thread-id": "t2",
      "input-messages": [{ text: "对象形式的问题" }],
      "last-assistant-message": " 回答 ",
    });
    const u = parseCodexNotify(raw);
    expect(u?.question).toBe("对象形式的问题");
    expect(u?.answer).toBe("回答");
  });
});
