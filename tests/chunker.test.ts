import { describe, expect, test } from "bun:test";
import { StreamingSentenceChunker } from "../src/core/chunker.ts";

describe("StreamingSentenceChunker", () => {
  test("emits sentences as soon as boundaries arrive", () => {
    const c = new StreamingSentenceChunker();
    expect(c.push("先说结论。")).toEqual(["先说结论。"]);
    expect(c.push("这段回答值得")).toEqual([]);
    expect(c.push("一看！它讲了缓存。")).toEqual(["这段回答值得一看！", "它讲了缓存。"]);
    expect(c.flush()).toEqual([]);
  });

  test("handles boundaries split across deltas", () => {
    const c = new StreamingSentenceChunker();
    const chunks: string[] = [];
    for (const delta of ["第一句话", "还没结束", "。第二", "句话！"]) chunks.push(...c.push(delta));
    chunks.push(...c.flush());
    expect(chunks).toEqual(["第一句话还没结束。", "第二句话！"]);
  });

  test("does not split decimals or versions", () => {
    const c = new StreamingSentenceChunker();
    expect(c.push("版本 1.2.3 修复了问题。")).toEqual(["版本 1.2.3 修复了问题。"]);
    expect(c.flush()).toEqual([]);
  });

  test("splits on newlines and keeps English periods", () => {
    const c = new StreamingSentenceChunker();
    const out = [...c.push("First sentence. Second one"), ...c.flush()];
    expect(out[0]).toBe("First sentence.");
    expect(out[1]).toBe("Second one");
  });

  test("splits overly long sentences at soft breaks", () => {
    const c = new StreamingSentenceChunker({ maxLen: 40, minSplitLen: 10 });
    const long = "这是一句非常非常长的话，" + "里面有很多很多的细节和补充说明".repeat(5);
    const out = c.push(long);
    expect(out.length).toBeGreaterThan(0);
    for (const chunk of out) expect(chunk.length).toBeLessThanOrEqual(45);
    const rest = c.flush();
    expect([...out, ...rest].join("")).toContain("细节");
  });

  test("sanitizes markdown before emitting", () => {
    const c = new StreamingSentenceChunker();
    const out = [...c.push("**重点**：这里用了 `Redis`。"), ...c.flush()];
    expect(out).toEqual(["重点：这里用了 Redis。"]);
  });

  test("skips punctuation-only fragments", () => {
    const c = new StreamingSentenceChunker();
    const out = [...c.push("……。"), ...c.flush()];
    expect(out).toEqual([]);
  });
});
