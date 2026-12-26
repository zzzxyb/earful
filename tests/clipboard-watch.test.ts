import { describe, expect, test } from "bun:test";
import { ClipboardWatcher } from "../src/integrations/clipboard-watch.ts";

function makeWatcher(initial: string, minChars = 10) {
  let clip: string | null = initial;
  const spoken: string[] = [];
  const logs: string[] = [];
  const watcher = new ClipboardWatcher({
    pollMs: 60_000,
    minChars,
    readClipboard: () => clip,
    onText: (text) => {
      spoken.push(text);
    },
    log: (m) => logs.push(m),
  });
  watcher.start(); // records baseline
  watcher.stop(); // we drive poll() manually in tests
  return {
    watcher,
    spoken,
    logs,
    setClip(next: string | null) {
      clip = next;
    },
  };
}

describe("ClipboardWatcher", () => {
  test("treats the clipboard at startup as baseline and ignores unchanged content", () => {
    const { watcher, spoken } = makeWatcher("这是一段启动前就在剪贴板里的很长的内容");
    watcher.poll();
    expect(spoken).toEqual([]);
  });

  test("speaks new clipboard text once it reaches minChars", () => {
    const { watcher, spoken, setClip } = makeWatcher("baseline");
    setClip("太短");
    watcher.poll();
    expect(spoken).toEqual([]);

    const answer = "这是一段足够长的 AI 回答，复制之后应该被自动讲解。";
    setClip(answer);
    watcher.poll();
    expect(spoken).toEqual([answer]);

    watcher.poll(); // unchanged
    expect(spoken.length).toBe(1);
  });

  test("does not repeat the same text even if the clipboard changes away and back", () => {
    const { watcher, spoken, setClip } = makeWatcher("baseline");
    const answer = "同一段很长的回答内容，不应该因为反复复制而重复播报。";
    setClip(answer);
    watcher.poll();
    setClip("other");
    watcher.poll();
    setClip(answer);
    watcher.poll();
    expect(spoken).toEqual([answer]);
  });

  test("tolerates null reads and throwing onText", () => {
    let clip: string | null = "baseline";
    const logs: string[] = [];
    const watcher = new ClipboardWatcher({
      pollMs: 60_000,
      minChars: 5,
      readClipboard: () => clip,
      onText: () => {
        throw new Error("boom");
      },
      log: (m) => logs.push(m),
    });
    watcher.start();
    watcher.stop();
    watcher.poll();
    clip = null;
    watcher.poll();
    clip = "这是一段会触发异常的长文本";
    watcher.poll();
    expect(logs.some((l) => l.includes("boom"))).toBe(true);
  });
});
