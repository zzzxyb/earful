import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/core/config.ts";
import type { PlaybackHandle, Speaker } from "../src/core/player.ts";
import type { AudioTtsProvider, TtsResolver } from "../src/core/tts.ts";
import { EarfulDaemon } from "../src/daemon.ts";
import { isClaudeHookInstalled } from "../src/integrations/claude-hooks.ts";
import { readCodexNotify } from "../src/integrations/codex-notify.ts";

const ENV_KEYS = [
  "EARFUL_HOME",
  "EARFUL_CLAUDE_SETTINGS",
  "EARFUL_CODEX_CONFIG",
  "EARFUL_LLM_API_KEY",
  "EARFUL_LLM_BASE_URL",
  "EARFUL_LLM_MODEL",
  "EARFUL_TTS_PROVIDER",
  "EARFUL_TTS_API_KEY",
  "EARFUL_AZURE_ENDPOINT",
  "OPENAI_API_KEY",
  "DEEPSEEK_API_KEY",
  "DASHSCOPE_API_KEY",
  "AZURE_SPEECH_KEY",
  "AZURE_SPEECH_REGION",
];

let savedEnv: Record<string, string | undefined>;
let dir: string;
let claudePath: string;
let codexPath: string;

beforeEach(() => {
  savedEnv = {};
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  dir = mkdtempSync(join(tmpdir(), "earful-setup-api-"));
  process.env.EARFUL_HOME = join(dir, "home");
  claudePath = join(dir, "claude", "settings.json");
  codexPath = join(dir, "codex", "config.toml");
  process.env.EARFUL_CLAUDE_SETTINGS = claudePath;
  process.env.EARFUL_CODEX_CONFIG = codexPath;
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  rmSync(dir, { recursive: true, force: true });
});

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

const fakeProvider: AudioTtsProvider = {
  id: "edge",
  label: "Fake Edge",
  async synthesizeToFile() {
    return join(tmpdir(), "earful-never-used.mp3");
  },
  close() {},
};

const fakeTtsService: TtsResolver = {
  resolve() {
    return fakeProvider;
  },
  close() {},
};

async function waitFor(cond: () => boolean | Promise<boolean>, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error("waitFor timed out");
}

describe("web setup API", () => {
  test("serves setup page, masks keys, saves config, toggles agents, tests LLM and previews TTS", async () => {
    let failLlm = false;
    const llmRequests: Array<Record<string, unknown>> = [];
    const audioRequests: Array<{ path: string; auth: string | null; body: Record<string, unknown> }> = [];
    const mock = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      async fetch(req) {
        const url = new URL(req.url);
        if (url.pathname === "/v1/audio/speech") {
          const body = (await req.json()) as Record<string, unknown>;
          audioRequests.push({ path: url.pathname, auth: req.headers.get("authorization"), body });
          return new Response(new Uint8Array([1, 2, 3, 4]), { headers: { "Content-Type": "audio/mpeg" } });
        }
        if (url.pathname === "/v1/chat/completions") {
          const body = (await req.json()) as Record<string, unknown>;
          llmRequests.push(body);
          if (failLlm) return new Response("bad key", { status: 401 });
          return new Response(
            JSON.stringify({ choices: [{ message: { content: "OK" } }] }),
            { headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response("not found", { status: 404 });
      },
    });

    const port = 45000 + Math.floor(Math.random() * 2000);
    const config = loadConfig();
    config.daemon.port = port;
    const token = "setup-token";
    const daemon = new EarfulDaemon({ config, token, noWatchers: true, speaker: fakeSpeaker(), ttsService: fakeTtsService });
    await daemon.start(port);
    const base = `http://127.0.0.1:${port}`;
    const headers = { "Content-Type": "application/json", "x-earful-token": token };
    const getJson = async (path: string) => (await (await fetch(`${base}${path}`, { headers })).json()) as Record<string, any>;
    const postJson = async (path: string, body: unknown) => {
      const res = await fetch(`${base}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
      const json = (await res.json()) as Record<string, any>;
      return { status: res.status, json };
    };

    try {
      // Setup page is public static HTML; API requires the token.
      const page = await fetch(`${base}/setup`);
      expect(page.status).toBe(200);
      const html = await page.text();
      expect(html).toContain("Earful 设置");
      expect(html).toContain("接入你的 Agent");
      expect((await fetch(`${base}/api/setup/status`)).status).toBe(401);

      const initial = await getJson("/api/setup/status");
      expect(initial.ok).toBe(true);
      const s0 = initial.status;
      expect(Array.isArray(s0.agents)).toBe(true);
      expect(s0.agents.map((a: { id: string }) => a.id)).toEqual(["claude-code", "codex", "orca"]);
      expect(s0.tts.voices.length).toBeGreaterThan(5);
      expect(s0.autostart).toBeDefined();
      expect(s0.tray).toBeDefined();
      expect(s0.llm.hasKey).toBe(false);

      // Save LLM settings; the raw key must never come back from the API.
      const secret = "sk-super-secret-key-123456";
      const saved = await postJson("/api/setup/config", {
        llm: { baseUrl: `http://127.0.0.1:${mock.port}/v1`, model: "test-model", apiKey: secret, enabled: true },
      });
      expect(saved.status).toBe(200);
      expect(saved.json.ok).toBe(true);
      expect(saved.json.status.llm.hasKey).toBe(true);
      expect(saved.json.status.llm.keyMasked).toContain("3456");
      expect(JSON.stringify(saved.json)).not.toContain(secret);
      expect(loadConfig().llm.apiKey).toBe(secret);

      // Omitting apiKey keeps the existing key.
      const saved2 = await postJson("/api/setup/config", { llm: { model: "test-model-2" } });
      expect(saved2.json.status.llm.model).toBe("test-model-2");
      expect(loadConfig().llm.apiKey).toBe(secret);

      // Invalid values are rejected atomically.
      const bad = await postJson("/api/setup/config", { tts: { rate: "fast" } });
      expect(bad.status).toBe(400);
      expect(bad.json.ok).toBe(false);
      expect(String(bad.json.error)).toContain("语速");
      expect(loadConfig().tts.rate).toBe("-5%");

      // LLM connection test (success and failure).
      const llmOk = await postJson("/api/setup/llm-test", {});
      expect(llmOk.json.ok).toBe(true);
      expect(llmOk.json.message).toContain("test-model-2");
      expect(llmRequests.length).toBe(1);
      failLlm = true;
      const llmBad = await postJson("/api/setup/llm-test", {});
      expect(llmBad.json.ok).toBe(false);
      expect(String(llmBad.json.error)).toContain("401");
      failLlm = false;

      // Claude Code agent toggle.
      const claudeOn = await postJson("/api/setup/agent", { agent: "claude-code", enabled: true });
      expect(claudeOn.json.ok).toBe(true);
      expect(isClaudeHookInstalled(claudePath)).toBe(true);
      expect(claudeOn.json.status.agents.find((a: { id: string }) => a.id === "claude-code").enabled).toBe(true);
      const claudeOff = await postJson("/api/setup/agent", { agent: "claude-code", enabled: false });
      expect(claudeOff.json.ok).toBe(true);
      expect(isClaudeHookInstalled(claudePath)).toBe(false);

      // Codex agent toggle preserves and restores the existing notify.
      mkdirSync(join(dir, "codex"), { recursive: true });
      writeFileSync(codexPath, 'notify = ["/old/client", "turn-ended"]\nmodel = "gpt-x"\n');
      const codexOn = await postJson("/api/setup/agent", { agent: "codex", enabled: true });
      expect(codexOn.json.ok).toBe(true);
      const installedToml = readFileSync(codexPath, "utf8");
      expect(installedToml).toContain("hook");
      expect(installedToml).toContain('model = "gpt-x"');
      expect(codexOn.json.status.agents.find((a: { id: string }) => a.id === "codex").enabled).toBe(true);
      const codexOff = await postJson("/api/setup/agent", { agent: "codex", enabled: false });
      expect(codexOff.json.ok).toBe(true);
      expect(readCodexNotify(readFileSync(codexPath, "utf8"))).toEqual(["/old/client", "turn-ended"]);

      // Orca toggle updates config and status.
      const orcaOff = await postJson("/api/setup/agent", { agent: "orca", enabled: false });
      expect(orcaOff.json.ok).toBe(true);
      expect(orcaOff.json.status.agents.find((a: { id: string }) => a.id === "orca").enabled).toBe(false);
      expect(loadConfig().adapters.orca).toBe(false);
      const orcaOn = await postJson("/api/setup/agent", { agent: "orca", enabled: true });
      expect(orcaOn.json.status.agents.find((a: { id: string }) => a.id === "orca").enabled).toBe(true);

      // TTS preview through the OpenAI-compatible provider (local mock server).
      const ttsSaved = await postJson("/api/setup/config", {
        tts: {
          provider: "openai",
          baseUrl: `http://127.0.0.1:${mock.port}/v1`,
          model: "gpt-4o-mini-tts",
          voice: "coral",
          apiKey: "tts-test-key",
        },
      });
      expect(ttsSaved.json.ok).toBe(true);
      const preview = await fetch(`${base}/api/setup/tts-preview`, {
        method: "POST",
        headers,
        body: "{}",
      });
      expect(preview.status).toBe(200);
      expect(preview.headers.get("content-type")).toContain("audio/mpeg");
      expect(Array.from(new Uint8Array(await preview.arrayBuffer()))).toEqual([1, 2, 3, 4]);
      expect(audioRequests.length).toBe(1);
      expect(audioRequests[0]!.auth).toBe("Bearer tts-test-key");
      expect(audioRequests[0]!.body.voice).toBe("coral");

      // System TTS cannot be previewed in the browser.
      await postJson("/api/setup/config", { tts: { provider: "system" } });
      const previewSystem = await postJson("/api/setup/tts-preview", {});
      expect(previewSystem.status).toBe(400);
      expect(String(previewSystem.json.error)).toContain("系统语音");

      // Test-speak triggers a full setup-sourced session.
      const spoke = await postJson("/api/setup/test", {});
      expect(spoke.json.ok).toBe(true);
      await waitFor(async () => {
        const s = await getJson("/api/status");
        return s.current?.status === "done" && s.current?.source === "setup";
      });
      const finalStatus = await getJson("/api/setup/status");
      expect(finalStatus.status.clipboard.watch).toBe(false);
    } finally {
      daemon.stop();
      mock.stop(true);
    }
  });
});
