import { describe, expect, test } from "bun:test";
import { basename } from "node:path";
import { defaultConfig } from "../src/core/config.ts";
import { SessionRunner, type SessionDeps } from "../src/core/pipeline.ts";
import type { PlaybackHandle, PlaybackResult, Speaker } from "../src/core/player.ts";
import type { AudioTtsProvider } from "../src/core/tts.ts";
import type { EarfulEvent, Utterance } from "../src/core/types.ts";

type PlayMode = "auto" | "manual";

interface FakeSpeaker extends Speaker {
  played: string[];
  kills: number;
}

function createFakeSpeaker(modes: PlayMode[] = [], delayMs = 5): FakeSpeaker {
  let callIndex = 0;
  const played: string[] = [];
  const speaker: FakeSpeaker = {
    played,
    kills: 0,
    info: () => ({ audioBackend: "fake-player", systemTts: "fake-tts" }),
    playAudioFile(path: string): PlaybackHandle {
      const label = "audio:" + basename(path);
      played.push(label);
      return makeHandle(modes[callIndex++] ?? "auto", delayMs, () => {
        speaker.kills++;
      });
    },
    speakDirect(text: string): PlaybackHandle {
      played.push("direct:" + text);
      return makeHandle(modes[callIndex++] ?? "auto", delayMs, () => {
        speaker.kills++;
      });
    },
  };
  return speaker;
}

function makeHandle(mode: PlayMode, delayMs: number, onKill: () => void): PlaybackHandle {
  let resolveFn!: (r: PlaybackResult) => void;
  let settled = false;
  const done = new Promise<PlaybackResult>((resolve) => {
    resolveFn = (r) => {
      if (settled) return;
      settled = true;
      resolve(r);
    };
  });
  let timer: ReturnType<typeof setTimeout> | null = null;
  if (mode === "auto") {
    timer = setTimeout(() => resolveFn({ code: 0, killed: false }), delayMs);
  }
  return {
    done,
    kill: () => {
      if (timer) clearTimeout(timer);
      onKill();
      resolveFn({ code: 0, killed: true });
    },
  };
}

function createFakeEdge(fail = false): AudioTtsProvider & { synthCalls: string[] } {
  const synthCalls: string[] = [];
  return {
    id: "edge",
    label: "Fake Edge",
    synthCalls,
    async synthesizeToFile(text: string) {
      synthCalls.push(text);
      if (fail) throw new Error("edge down");
      return `/fake/audio-${synthCalls.length}.mp3`;
    },
    close() {},
  } as unknown as AudioTtsProvider & { synthCalls: string[] };
}

function makeDeps(overrides: Partial<SessionDeps> = {}): {
  deps: SessionDeps;
  events: EarfulEvent[];
  finished: Array<{ status: string }>;
} {
  const events: EarfulEvent[] = [];
  const finished: Array<{ status: string }> = [];
  const base: SessionDeps = {
    config: defaultConfig(),
    llm: { enabled: false, baseUrl: "", apiKey: "", model: "", provider: "none" },
    audioProvider: createFakeEdge(),
    speaker: createFakeSpeaker(),
    emit: (e) => events.push(e),
    onFinished: (_runner, status) => finished.push({ status }),
  };
  return { deps: { ...base, ...overrides }, events, finished };
}

async function waitFor(cond: () => boolean, timeoutMs = 3000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (cond()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error("waitFor timed out");
}

const utterance: Utterance = {
  source: "test",
  question: "这是干什么的？",
  answer: "先说结论：这段代码用 Redis 做缓存。\n\n它解决的问题是数据库压力太大。\n\n最后建议你重点看第二部分。",
};

describe("SessionRunner (fallback, no LLM)", () => {
  test("speaks every chunk through the TTS and playback pipeline", async () => {
    const speaker = createFakeSpeaker();
    const edge = createFakeEdge();
    const { deps, events, finished } = makeDeps({ speaker, audioProvider: edge });
    const runner = new SessionRunner(utterance, deps);
    runner.start();
    await runner.wait();

    expect(runner.snapshot.status).toBe("done");
    expect(finished).toEqual([{ status: "done" }]);
    expect(runner.snapshot.chunks.length).toBeGreaterThanOrEqual(2);
    expect(speaker.played.length).toBe(runner.snapshot.chunks.length);
    expect(edge.synthCalls.length).toBe(runner.snapshot.chunks.length);
    expect(runner.snapshot.chunks.every((c) => c.state === "done")).toBe(true);
    expect(runner.snapshot.script).toContain("Redis");

    const types = events.map((e) => e.type);
    expect(types[0]).toBe("session:start");
    expect(types).toContain("chunk:add");
    expect(types).toContain("chunk:start");
    expect(types).toContain("chunk:end");
    expect(types[types.length - 1]).toBe("session:done");
    // chunk:end events happen in order
    const ends = events.filter((e) => e.type === "chunk:end").map((e) => (e as { seq: number }).seq);
    expect(ends).toEqual(runner.snapshot.chunks.map((c) => c.seq));
  });

  test("uses the cached script when provided", async () => {
    const speaker = createFakeSpeaker();
    const { deps } = makeDeps({ speaker });
    const runner = new SessionRunner(utterance, deps, "这是缓存里的讲解稿。只有两句。");
    runner.start();
    await runner.wait();
    expect(runner.snapshot.llm).toBe("cache");
    expect(runner.snapshot.script).toBe("这是缓存里的讲解稿。只有两句。");
    expect(runner.snapshot.status).toBe("done");
  });

  test("falls back to system TTS when Edge synthesis fails", async () => {
    const speaker = createFakeSpeaker();
    const edge = createFakeEdge(true);
    const { deps, events } = makeDeps({ speaker, audioProvider: edge });
    const runner = new SessionRunner(utterance, deps);
    runner.start();
    await runner.wait();
    expect(runner.snapshot.status).toBe("done");
    expect(runner.snapshot.tts).toBe("system");
    expect(speaker.played.every((p) => p.startsWith("direct:"))).toBe(true);
    expect(events.some((e) => e.type === "warning")).toBe(true);
    // Only the first failure is attempted; after switching, Edge is not called again.
    expect(edge.synthCalls.length).toBe(1);
  });
});

describe("SessionRunner controls", () => {
  test("pause kills the current chunk and resume replays it", async () => {
    const speaker = createFakeSpeaker(["auto", "manual", "auto", "auto"]);
    const { deps } = makeDeps({ speaker });
    const runner = new SessionRunner(utterance, deps);
    runner.start();

    await waitFor(() => speaker.played.length >= 2);
    expect(runner.pause()).toBe(true);
    expect(runner.snapshot.status).toBe("paused");
    expect(speaker.kills).toBe(1);

    await new Promise((r) => setTimeout(r, 20));
    // nothing new should start while paused
    const playedWhilePaused = speaker.played.length;
    await new Promise((r) => setTimeout(r, 20));
    expect(speaker.played.length).toBe(playedWhilePaused);

    expect(runner.resume()).toBe(true);
    await runner.wait();
    expect(runner.snapshot.status).toBe("done");
    // the second chunk was attempted twice (original + replay after resume)
    const counts = new Map<string, number>();
    for (const p of speaker.played) counts.set(p, (counts.get(p) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBe(2);
  });

  test("skip marks the current chunk skipped and moves on", async () => {
    const speaker = createFakeSpeaker(["manual", "auto", "auto", "auto"]);
    const { deps, events } = makeDeps({ speaker });
    const runner = new SessionRunner(utterance, deps);
    runner.start();

    await waitFor(() => speaker.played.length >= 1);
    expect(runner.skip()).toBe(true);
    await runner.wait();

    expect(runner.snapshot.status).toBe("done");
    expect(runner.snapshot.chunks[0]!.state).toBe("skipped");
    expect(runner.snapshot.chunks.slice(1).every((c) => c.state === "done")).toBe(true);
    expect(events.some((e) => e.type === "chunk:skip" && e.seq === 0)).toBe(true);
  });

  test("stop cancels the session and prevents further playback", async () => {
    const speaker = createFakeSpeaker(["manual", "auto", "auto", "auto"]);
    const { deps, events, finished } = makeDeps({ speaker });
    const runner = new SessionRunner(utterance, deps);
    runner.start();

    await waitFor(() => speaker.played.length >= 1);
    runner.stop();
    await runner.wait();

    expect(runner.snapshot.status).toBe("cancelled");
    expect(finished).toEqual([{ status: "cancelled" }]);
    expect(events.some((e) => e.type === "session:cancelled")).toBe(true);
    expect(events.some((e) => e.type === "session:done")).toBe(false);
    expect(speaker.played.length).toBe(1);
  });

  test("invalid control calls return false", async () => {
    const { deps } = makeDeps();
    const runner = new SessionRunner(utterance, deps);
    expect(runner.pause()).toBe(false);
    expect(runner.resume()).toBe(false);
    expect(runner.skip()).toBe(false);
  });
});

describe("SessionRunner with a streaming LLM", () => {
  test("streams SSE deltas into the script and chunks", async () => {
    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch() {
        const encoder = new TextEncoder();
        const parts = ["先说结论，", "这段回答值得精读。", "它用 Redis 解决", "数据库压力。"];
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            for (const part of parts) {
              const payload = JSON.stringify({ choices: [{ delta: { content: part } }] });
              controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
              await new Promise((r) => setTimeout(r, 5));
            }
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            controller.close();
          },
        });
        return new Response(stream, { headers: { "Content-Type": "text/event-stream" } });
      },
    });

    try {
      const speaker = createFakeSpeaker();
      const { deps, events } = makeDeps({
        speaker,
        llm: {
          enabled: true,
          baseUrl: `http://127.0.0.1:${server.port}/v1`,
          apiKey: "test-key",
          model: "test-model",
          provider: "test",
        },
      });
      const runner = new SessionRunner(utterance, deps);
      runner.start();
      await runner.wait();

      expect(runner.snapshot.status).toBe("done");
      expect(runner.snapshot.llm).toBe("llm");
      expect(runner.snapshot.script).toBe("先说结论，这段回答值得精读。它用 Redis 解决数据库压力。");
      expect(runner.snapshot.chunks.map((c) => c.text)).toEqual([
        "先说结论，这段回答值得精读。",
        "它用 Redis 解决数据库压力。",
      ]);
      expect(events.filter((e) => e.type === "script:delta").length).toBe(4);
    } finally {
      server.stop(true);
    }
  });

  test("falls back to extractive script when the LLM request fails", async () => {
    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch() {
        return new Response("upstream exploded", { status: 500 });
      },
    });
    try {
      const speaker = createFakeSpeaker();
      const { deps, events } = makeDeps({
        speaker,
        llm: {
          enabled: true,
          baseUrl: `http://127.0.0.1:${server.port}/v1`,
          apiKey: "test-key",
          model: "test-model",
          provider: "test",
        },
      });
      const runner = new SessionRunner(utterance, deps);
      runner.start();
      await runner.wait();

      expect(runner.snapshot.status).toBe("done");
      expect(runner.snapshot.llm).toBe("fallback");
      expect(runner.snapshot.script).toContain("还没有配置大模型");
      expect(events.some((e) => e.type === "warning")).toBe(true);
      expect(speaker.played.length).toBe(runner.snapshot.chunks.length);
    } finally {
      server.stop(true);
    }
  });
});
