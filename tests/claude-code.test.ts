import { describe, expect, test } from "bun:test";
import { claudeHookToUtterance, parseClaudeTranscript } from "../src/adapters/claude-code.ts";

function line(obj: unknown): string {
  return JSON.stringify(obj);
}

describe("parseClaudeTranscript", () => {
  test("picks the latest question and all assistant text after it", () => {
    const jsonl = [
      line({ type: "user", message: { role: "user", content: "旧问题" } }),
      line({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "旧回答" }] } }),
      line({ type: "user", message: { role: "user", content: "缓存为什么失效？" } }),
      line({ type: "assistant", message: { role: "assistant", content: [{ type: "thinking", thinking: "思考中" }] } }),
      line({
        type: "assistant",
        message: {
          role: "assistant",
          content: [
            { type: "text", text: "我先查一下代码。" },
            { type: "tool_use", name: "Read", input: {} },
          ],
        },
      }),
      line({ type: "user", message: { role: "user", content: [{ type: "tool_result", content: "file..." }] } }),
      line({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "结论：过期时间写错了。" }] } }),
    ].join("\n");

    const result = parseClaudeTranscript(jsonl);
    expect(result.question).toBe("缓存为什么失效？");
    expect(result.answer).toBe("我先查一下代码。\n\n结论：过期时间写错了。");
  });

  test("ignores tool_result user records when finding the question", () => {
    const jsonl = [
      line({ type: "user", message: { role: "user", content: "真正的问题" } }),
      line({ type: "user", message: { role: "user", content: [{ type: "tool_result", content: "ok" }] } }),
      line({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "答案" }] } }),
    ].join("\n");
    const result = parseClaudeTranscript(jsonl);
    expect(result.question).toBe("真正的问题");
    expect(result.answer).toBe("答案");
  });

  test("strips system reminders and ignores meta / slash-command prompts", () => {
    const jsonl = [
      line({ type: "user", message: { role: "user", content: "问题\n<system-reminder>内部提示</system-reminder>" } }),
      line({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "回答" }] } }),
      line({ type: "user", message: { role: "user", content: "<command-name>/clear</command-name>" } }),
      line({ type: "user", isMeta: true, message: { role: "user", content: "meta" } }),
      line({ type: "assistant", isSidechain: true, message: { role: "assistant", content: [{ type: "text", text: "subagent" }] } }),
    ].join("\n");
    const result = parseClaudeTranscript(jsonl);
    expect(result.question).toBe("问题");
    expect(result.answer).toBe("回答");
  });

  test("tolerates malformed lines and string content", () => {
    const jsonl = [
      "not json",
      line({ type: "user", message: { role: "user", content: "字符串问题" } }),
      line({ type: "assistant", message: { role: "assistant", content: "字符串回答" } }),
    ].join("\n");
    expect(parseClaudeTranscript(jsonl)).toEqual({ question: "字符串问题", answer: "字符串回答" });
  });
});

describe("claudeHookToUtterance", () => {
  const transcript = [
    line({ type: "user", message: { role: "user", content: "原始提问" } }),
    line({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "完整回答" }] } }),
  ].join("\n");

  test("reads the transcript path from the hook input", () => {
    const raw = JSON.stringify({
      session_id: "sess-1",
      transcript_path: "/tmp/fake.jsonl",
      hook_event_name: "Stop",
    });
    const u = claudeHookToUtterance(raw, (p) => (p === "/tmp/fake.jsonl" ? transcript : null));
    expect(u).toEqual({ question: "原始提问", answer: "完整回答", source: "claude-code", sessionId: "sess-1" });
  });

  test("falls back to last_assistant_message when the transcript is unavailable", () => {
    const raw = JSON.stringify({
      session_id: "sess-2",
      transcript_path: "/does/not/exist",
      hook_event_name: "Stop",
      last_assistant_message: "兜底回答",
    });
    const u = claudeHookToUtterance(raw, () => null);
    expect(u).toEqual({ answer: "兜底回答", source: "claude-code", sessionId: "sess-2", question: undefined });
  });

  test("returns null for other hook events and empty input", () => {
    expect(claudeHookToUtterance(JSON.stringify({ hook_event_name: "PreToolUse" }))).toBeNull();
    expect(claudeHookToUtterance("not json")).toBeNull();
    expect(claudeHookToUtterance(JSON.stringify({ hook_event_name: "Stop" }))).toBeNull();
  });
});
