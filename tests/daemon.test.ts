import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { configPath, loadConfig } from "../src/core/config.ts";
import type { PlaybackHandle, Speaker } from "../src/core/player.ts";
import type { AudioTtsProvider, TtsResolver } from "../src/core/tts.ts";
import { EarfulDaemon } from "../src/daemon.ts";

function fakeSpeaker(): Speaker {
  return {
    info: () => ({ audioBackend: "fake", systemTts: "fake" }),
    playAudioFile(): PlaybackHandle {
      return { done: Promise.resolve({ code: 0, killed: false }), kill() {} };
    },
    speakDirect(): PlaybackHandle {
      return { done: Promise.resolve({ code: 0, killed: false }), kill() {} };
    },
  };
}

let edgeCalls = 0;
const fakeEdge = {
  id: "edge",
  label: "Fake Edge",
  async synthesizeToFile(_text: string) {
    edgeCalls++;
    return "/fake/audio.mp3";
  },
  close() {},
} as unknown as AudioTtsProvider;

const fakeTtsService = {
  resolve(tts: { provider: string }) {
    return tts.provider === "system" ? null : fakeEdge;
  },
  close() {},
} as unknown as TtsResolver;

let home: string;
let savedHome: string | undefined;

beforeEach(() => {
  edgeCalls = 0;
  home = mkdtempSync(join(tmpdir(), "earful-daemon-"));
  savedHome = process.env.EARFUL_HOME;
  process.env.EARFUL_HOME = home;
  delete process.env.EARFUL_LLM_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.DEEPSEEK_API_KEY;
  delete process.env.DASHSCOPE_API_KEY;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.EARFUL_HOME;
  else process.env.EARFUL_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

async function waitFor(cond: () => boolean | Promise<boolean>, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error("waitFor timed out");
}

describe("EarfulDaemon HTTP API", () => {
  test("enqueues, dedupes, replays, and persists history", async () => {
    const port = 45000 + Math.floor(Math.random() * 2000);
    const config = loadConfig();
    config.daemon.port = port;
    config.playback.dedupeWindowSec = 90;
    const token = "test-token";
    const daemon = new EarfulDaemon({ config, token, noWatchers: true, speaker: fakeSpeaker(), ttsService: fakeTtsService });
    await daemon.start(port);
    const base = `http://127.0.0.1:${port}`;
    try {
      const health = (await (await fetch(`${base}/health`)).json()) as { ok: boolean; name: string };
      expect(health.ok).toBe(true);
      expect(health.name).toBe("earful");

      // auth required
      const unauth = await fetch(`${base}/api/status`);
      expect(unauth.status).toBe(401);

      const headers = { "Content-Type": "application/json", "x-earful-token": token };
      const post = async (path: string, body: unknown) =>
        (await fetch(`${base}${path}`, { method: "POST", headers, body: JSON.stringify(body) })).json() as Promise<{
          ok: boolean;
          sessionId?: string;
          deduped?: boolean;
          cached?: boolean;
          error?: string;
        }>;

      const body = {
        utterance: {
          question: "这段代码干什么？",
          answer: "先说结论：这段代码用 Redis 做缓存。\n\n它解决数据库压力太大的问题。\n\n建议重点看第二部分。",
          source: "cli",
        },
      };
      const first = await post("/api/utterance", body);
      expect(first.ok).toBe(true);
      expect(first.deduped).toBe(false);

      // identical answer within the dedupe window is skipped
      const dup = await post("/api/utterance", body);
      expect(dup.ok).toBe(true);
      expect(dup.deduped).toBe(true);

      // wait for completion
      let status: { ok: boolean; current: { status: string; chunks: Array<{ state: string }> } | null; recent: unknown[] } | null =
        null;
      await waitFor(async () => {
        const res = await fetch(`${base}/api/status`, { headers });
        status = (await res.json()) as typeof status;
        return status?.current?.status === "done";
      });
      expect(status!.current!.chunks.every((c) => c.state === "done")).toBe(true);
      expect(status!.recent.length).toBe(1);

      // replay works from cache and is not deduped
      const replay = (await post("/api/control", { action: "replay" })) as {
        ok: boolean;
        result?: { cached?: boolean; deduped?: boolean };
      };
      expect(replay.ok).toBe(true);
      expect(replay.result?.cached).toBe(true);

      // force bypasses dedupe
      const forced = await post("/api/utterance", { utterance: { ...body.utterance, force: true } });
      expect(forced.ok).toBe(true);
      expect(forced.deduped).toBe(false);

      await waitFor(async () => {
        const res = await fetch(`${base}/api/status`, { headers });
        const s = (await res.json()) as { current: { status: string } | null };
        return s.current?.status === "done";
      });

      // replays and cache hits do not duplicate history entries
      const hist = (await (await fetch(`${base}/api/history`, { headers })).json()) as { history: unknown[] };
      expect(hist.history.length).toBe(1);

      // invalid body
      const bad = await post("/api/utterance", { utterance: { answer: "   " } });
      expect(bad.ok).toBe(false);

      // control without active session returns an error but not a crash
      const pause = await post("/api/control", { action: "pause" });
      expect(pause.ok).toBe(false);
    } finally {
      daemon.stop();
    }
  });

  test("hot-reloads config.json when it changes (explicit reload and on next utterance)", async () => {
    const port = 45000 + Math.floor(Math.random() * 2000);
    const config = loadConfig();
    config.daemon.port = port;
    const token = "test-token";
    const daemon = new EarfulDaemon({ config, token, noWatchers: true, speaker: fakeSpeaker(), ttsService: fakeTtsService });
    await daemon.start(port);
    const base = `http://127.0.0.1:${port}`;
    const headers = { "Content-Type": "application/json", "x-earful-token": token };
    const post = async (path: string, body: unknown) =>
      (await fetch(`${base}${path}`, { method: "POST", headers, body: JSON.stringify(body) })).json() as Promise<{
        ok: boolean;
        reloaded?: boolean;
      }>;
    const getStatus = async () =>
      (await (await fetch(`${base}/api/status`, { headers })).json()) as {
        current: { status: string; tts: string } | null;
        config: { ttsProvider: string };
      };
    const waitDone = () =>
      waitFor(async () => (await getStatus()).current?.status === "done");

    try {
      // 1) default config: provider auto -> uses Edge
      await post("/api/utterance", { utterance: { answer: "第一段回答，用来验证热加载。", force: true, source: "cli" } });
      await waitDone();
      expect((await getStatus()).current?.tts).toBe("edge");
      expect(edgeCalls).toBeGreaterThan(0);

      // 2) change config on disk + explicit /api/reload
      await new Promise((r) => setTimeout(r, 15));
      writeFileSync(configPath(), JSON.stringify({ tts: { provider: "system" } }));
      const reload = await post("/api/reload", {});
      expect(reload.ok).toBe(true);
      expect(reload.reloaded).toBe(true);
      expect((await getStatus()).config.ttsProvider).toBe("system");

      const callsBefore = edgeCalls;
      await post("/api/utterance", { utterance: { answer: "第二段回答，这次应该使用系统语音。", force: true, source: "cli" } });
      await waitDone();
      expect((await getStatus()).current?.tts).toBe("system");
      expect(edgeCalls).toBe(callsBefore);

      // 3) change config again without /api/reload: the next utterance picks it up automatically
      await new Promise((r) => setTimeout(r, 15));
      writeFileSync(configPath(), JSON.stringify({ tts: { provider: "edge" } }));
      await post("/api/utterance", { utterance: { answer: "第三段回答，自动热加载回 Edge 语音。", force: true, source: "cli" } });
      await waitDone();
      expect((await getStatus()).current?.tts).toBe("edge");
      expect(edgeCalls).toBeGreaterThan(callsBefore);
    } finally {
      daemon.stop();
    }
  });
});
