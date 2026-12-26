import { describe, expect, test } from "bun:test";
import { answerHash, extractiveScript, stripAnsi, toSpeakable } from "../src/core/text.ts";

describe("stripAnsi", () => {
  test("removes CSI color codes", () => {
    expect(stripAnsi("\u001b[31merror\u001b[0m: bad")).toBe("error: bad");
  });
  test("removes OSC sequences", () => {
    expect(stripAnsi("\u001b]0;title\u0007hello")).toBe("hello");
  });
});

describe("toSpeakable", () => {
  test("strips markdown decorations but keeps words", () => {
    const input = "## 标题\n\n- **第一点**：用 `cache` 缓存\n- 第二点，见 [文档](https://example.com/a)";
    const out = toSpeakable(input);
    expect(out).toContain("标题");
    expect(out).toContain("第一点");
    expect(out).toContain("cache");
    expect(out).toContain("文档");
    expect(out).not.toContain("**");
    expect(out).not.toContain("https://");
    expect(out).not.toContain("#");
  });

  test("replaces fenced code with a spoken placeholder", () => {
    const out = toSpeakable("先说结论。\n```ts\nconst a = 1;\n```\n最后一句。");
    expect(out).toContain("这里有一段代码");
    expect(out).not.toContain("const a");
  });

  test("converts bracket labels and removes emoji and citations", () => {
    const out = toSpeakable("【一句话结论】这是答案[1] 🎉");
    expect(out).toContain("一句话结论");
    expect(out).toContain("这是答案");
    expect(out).not.toContain("【");
    expect(out).not.toContain("[1]");
    expect(out).not.toContain("🎉");
  });

  test("removes URLs and images", () => {
    const out = toSpeakable("看这个 ![图](https://x/y.png) 和 https://example.com/path 就行");
    expect(out).not.toContain("http");
    expect(out).toContain("看这个");
    expect(out).toContain("就行");
  });

  test("keeps CJK text intact", () => {
    expect(toSpeakable("这段回答值得精读，因为它解释了缓存失效。")).toBe("这段回答值得精读，因为它解释了缓存失效。");
  });
});

describe("answerHash", () => {
  test("ignores whitespace differences", () => {
    expect(answerHash("hello   world\nfoo")).toBe(answerHash("hello world foo"));
    expect(answerHash("a")).not.toBe(answerHash("b"));
  });
});

describe("extractiveScript", () => {
  test("summarizes without an LLM and mentions the question", () => {
    const answer =
      "先说结论：这段代码用 Redis 做缓存。\n\n它解决的问题是数据库压力太大。\n\n```js\nconst x = 1;\n```\n\n最后建议你重点看第二部分。";
    const script = extractiveScript("这是干什么的？", answer);
    expect(script).toContain("你刚才问的是：这是干什么的？");
    expect(script).toContain("Redis");
    expect(script).toContain("这里有一段代码");
    expect(script).not.toContain("const x");
  });

  test("truncates very long answers", () => {
    const long = Array.from({ length: 80 }, (_, i) => `这是第${i}句话，内容比较长，用来测试截断。`).join("");
    const script = extractiveScript(undefined, long);
    expect(script.length).toBeLessThan(800);
    expect(script).toContain("后面的细节我就不逐字念了");
  });
});
