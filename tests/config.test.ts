import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  defaultConfig,
  effectiveLlm,
  ensureToken,
  loadConfig,
  maskSecret,
  mergeConfig,
  saveConfig,
  tokenPath,
} from "../src/core/config.ts";

const ENV_KEYS = [
  "EARFUL_HOME",
  "EARFUL_PORT",
  "EARFUL_TTS_PROVIDER",
  "EARFUL_TTS_VOICE",
  "EARFUL_LLM_MODEL",
  "EARFUL_LLM_BASE_URL",
  "EARFUL_LLM_API_KEY",
  "OPENAI_API_KEY",
  "DEEPSEEK_API_KEY",
  "DASHSCOPE_API_KEY",
];

let savedEnv: Record<string, string | undefined>;
let tempDir: string | null = null;

beforeEach(() => {
  savedEnv = {};
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
});

describe("mergeConfig", () => {
  test("returns defaults for empty input", () => {
    expect(mergeConfig({})).toEqual(defaultConfig());
    expect(mergeConfig(null)).toEqual(defaultConfig());
  });

  test("clamps and validates values", () => {
    const cfg = mergeConfig({
      llm: { model: "my-model", apiKey: "  key  " },
      tts: { provider: "bogus", rate: "fast", pitch: "low" },
      script: { durationSec: 9999 },
      daemon: { port: 80 },
      adapters: { orcaPollMs: 10 },
    });
    expect(cfg.llm.model).toBe("my-model");
    expect(cfg.llm.apiKey).toBe("key");
    expect(cfg.tts.provider).toBe("auto");
    expect(cfg.tts.rate).toBe("-5%");
    expect(cfg.tts.pitch).toBe("+0Hz");
    expect(cfg.script.durationSec).toBe(300);
    expect(cfg.daemon.port).toBe(1024);
    expect(cfg.adapters.orcaPollMs).toBe(400);
  });

  test("accepts valid voice rate and pitch", () => {
    const cfg = mergeConfig({ tts: { rate: "-8%", pitch: "-2Hz", voice: "zh-CN-YunxiNeural" } });
    expect(cfg.tts.rate).toBe("-8%");
    expect(cfg.tts.pitch).toBe("-2Hz");
    expect(cfg.tts.voice).toBe("zh-CN-YunxiNeural");
  });

  test("accepts pluggable TTS providers and their settings", () => {
    const openai = mergeConfig({
      tts: { provider: "openai", apiKey: "  k  ", baseUrl: "https://tts.example/v1", model: "tts-1-hd", region: " eastasia " },
    });
    expect(openai.tts.provider).toBe("openai");
    expect(openai.tts.apiKey).toBe("k");
    expect(openai.tts.baseUrl).toBe("https://tts.example/v1");
    expect(openai.tts.model).toBe("tts-1-hd");
    expect(openai.tts.region).toBe("eastasia");
    expect(mergeConfig({ tts: { provider: "azure" } }).tts.provider).toBe("azure");
    expect(mergeConfig({ tts: { provider: "azure" } }).tts.model).toBe("gpt-4o-mini-tts");
    expect(mergeConfig({ tts: { provider: "nope" } }).tts.provider).toBe("auto");
  });

  test("applies environment overrides", () => {
    process.env.EARFUL_PORT = "49123";
    process.env.EARFUL_TTS_PROVIDER = "system";
    process.env.EARFUL_TTS_VOICE = "zh-CN-YunxiNeural";
    const cfg = mergeConfig({});
    expect(cfg.daemon.port).toBe(49123);
    expect(cfg.tts.provider).toBe("system");
    expect(cfg.tts.voice).toBe("zh-CN-YunxiNeural");
  });
});

describe("effectiveLlm", () => {
  test("disabled when enable flag is false", () => {
    const cfg = defaultConfig();
    cfg.llm.enabled = false;
    cfg.llm.apiKey = "k";
    expect(effectiveLlm(cfg).enabled).toBe(false);
  });

  test("uses config key first", () => {
    const cfg = defaultConfig();
    cfg.llm.apiKey = "my-key";
    cfg.llm.model = "my-model";
    const llm = effectiveLlm(cfg);
    expect(llm.enabled).toBe(true);
    expect(llm.apiKey).toBe("my-key");
    expect(llm.model).toBe("my-model");
  });

  test("falls back to well-known environment variables", () => {
    process.env.DEEPSEEK_API_KEY = "ds-key";
    const llm = effectiveLlm(defaultConfig());
    expect(llm.enabled).toBe(true);
    expect(llm.provider).toBe("deepseek");
    expect(llm.baseUrl).toBe("https://api.deepseek.com/v1");
    expect(llm.model).toBe("deepseek-chat");
  });

  test("prefers OPENAI_API_KEY before DEEPSEEK_API_KEY", () => {
    process.env.OPENAI_API_KEY = "oa-key";
    process.env.DEEPSEEK_API_KEY = "ds-key";
    expect(effectiveLlm(defaultConfig()).provider).toBe("openai");
  });

  test("no key means disabled", () => {
    expect(effectiveLlm(defaultConfig()).enabled).toBe(false);
  });
});

describe("token and config files", () => {
  test("ensureToken creates a stable token file with tight permissions", () => {
    tempDir = mkdtempSync(join(tmpdir(), "earful-test-"));
    process.env.EARFUL_HOME = tempDir;
    const t1 = ensureToken();
    expect(t1.length).toBeGreaterThan(20);
    expect(existsSync(tokenPath())).toBe(true);
    expect(ensureToken()).toBe(t1);
    if (process.platform !== "win32") {
      expect(statSync(tokenPath()).mode & 0o777).toBe(0o600);
    }
  });

  test("saveConfig and loadConfig round-trip", () => {
    tempDir = mkdtempSync(join(tmpdir(), "earful-test-"));
    process.env.EARFUL_HOME = tempDir;
    const cfg = defaultConfig();
    cfg.llm.apiKey = "secret-key-123";
    cfg.tts.voice = "zh-CN-YunxiNeural";
    cfg.script.durationSec = 45;
    saveConfig(cfg);
    const loaded = loadConfig();
    expect(loaded.llm.apiKey).toBe("secret-key-123");
    expect(loaded.tts.voice).toBe("zh-CN-YunxiNeural");
    expect(loaded.script.durationSec).toBe(45);
  });
});

describe("maskSecret", () => {
  test("masks keys", () => {
    expect(maskSecret("")).toBe("");
    expect(maskSecret("short")).toBe("••••");
    expect(maskSecret("sk-1234567890abcdef")).toBe("sk-••••cdef");
  });
});
