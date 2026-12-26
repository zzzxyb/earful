import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultConfig } from "../src/core/config.ts";
import { AzureTtsEngine, EdgeTtsEngine, OpenAiTtsEngine, TtsService } from "../src/core/tts.ts";

const ENV_KEYS = [
  "EARFUL_TTS_API_KEY",
  "OPENAI_API_KEY",
  "AZURE_SPEECH_KEY",
  "AZURE_SPEECH_REGION",
  "EARFUL_AZURE_ENDPOINT",
];

let savedEnv: Record<string, string | undefined>;
let dir: string;

beforeEach(() => {
  savedEnv = {};
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  dir = mkdtempSync(join(tmpdir(), "earful-tts-"));
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  rmSync(dir, { recursive: true, force: true });
});

describe("OpenAiTtsEngine", () => {
  test("posts to /audio/speech, caches the MP3, and maps Edge voices to the default OpenAI voice", async () => {
    const requests: Array<{ path: string; auth: string | null; body: Record<string, unknown> }> = [];
    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      async fetch(req) {
        const body = (await req.json()) as Record<string, unknown>;
        requests.push({ path: new URL(req.url).pathname, auth: req.headers.get("authorization"), body });
        return new Response(new Uint8Array([1, 2, 3, 4, 5]), { headers: { "Content-Type": "audio/mpeg" } });
      },
    });
    try {
      const tts = {
        ...defaultConfig().tts,
        provider: "openai" as const,
        apiKey: "sk-tts-test",
        baseUrl: `http://127.0.0.1:${server.port}/v1/`,
        model: "gpt-4o-mini-tts",
        voice: "zh-CN-XiaoxiaoNeural",
      };
      const engine = new OpenAiTtsEngine(tts, dir);
      const path1 = await engine.synthesizeToFile("你好，老师来了。", { voice: tts.voice, rate: "-5%" });
      expect(existsSync(path1)).toBe(true);
      expect(statSync(path1).size).toBe(5);
      expect(path1.endsWith(".mp3")).toBe(true);
      expect(requests.length).toBe(1);
      expect(requests[0]!.path).toBe("/v1/audio/speech");
      expect(requests[0]!.auth).toBe("Bearer sk-tts-test");
      expect(requests[0]!.body).toMatchObject({
        model: "gpt-4o-mini-tts",
        input: "你好，老师来了。",
        voice: "alloy",
        response_format: "mp3",
      });
      expect(typeof requests[0]!.body.instructions).toBe("string");
      expect(requests[0]!.body.speed).toBeUndefined();

      // second call is served from cache
      const path2 = await engine.synthesizeToFile("你好，老师来了。", { voice: tts.voice, rate: "-5%" });
      expect(path2).toBe(path1);
      expect(requests.length).toBe(1);

      // tts-1-hd gets speed mapping and keeps explicit OpenAI voice names
      const engine2 = new OpenAiTtsEngine({ ...tts, model: "tts-1-hd" }, dir);
      await engine2.synthesizeToFile("另一句话。", { voice: "coral", rate: "-10%" });
      expect(requests.length).toBe(2);
      expect(requests[1]!.body).toMatchObject({ model: "tts-1-hd", voice: "coral", speed: 0.9 });
      expect(requests[1]!.body.instructions).toBeUndefined();
    } finally {
      server.stop(true);
    }
  });

  test("reports missing API key and HTTP errors clearly", async () => {
    const tts = { ...defaultConfig().tts, provider: "openai" as const, baseUrl: "http://127.0.0.1:9/v1" };
    const engine = new OpenAiTtsEngine(tts, dir);
    await expect(engine.synthesizeToFile("你好", { voice: "alloy", rate: "-5%" })).rejects.toThrow(/API Key/);

    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch() {
        return new Response("invalid api key", { status: 401 });
      },
    });
    try {
      const engine2 = new OpenAiTtsEngine(
        { ...tts, apiKey: "bad", baseUrl: `http://127.0.0.1:${server.port}/v1` },
        dir,
      );
      await expect(engine2.synthesizeToFile("你好", { voice: "alloy", rate: "-5%" })).rejects.toThrow(/HTTP 401/);
    } finally {
      server.stop(true);
    }
  });
});

describe("AzureTtsEngine", () => {
  test("sends SSML with prosody and escaped text, then caches", async () => {
    const requests: Array<{ path: string; key: string | null; format: string | null; body: string }> = [];
    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      async fetch(req) {
        requests.push({
          path: new URL(req.url).pathname,
          key: req.headers.get("ocp-apim-subscription-key"),
          format: req.headers.get("x-microsoft-outputformat"),
          body: await req.text(),
        });
        return new Response(new Uint8Array([9, 8, 7]), { headers: { "Content-Type": "audio/mpeg" } });
      },
    });
    process.env.EARFUL_AZURE_ENDPOINT = `http://127.0.0.1:${server.port}/azure-tts`;
    try {
      const tts = {
        ...defaultConfig().tts,
        provider: "azure" as const,
        apiKey: "az-key",
        region: "eastasia",
        apiKeyPresent: true,
      };
      const engine = new AzureTtsEngine(tts, dir);
      const path1 = await engine.synthesizeToFile("5 > 3 & '测试'", {
        voice: "zh-CN-YunxiNeural",
        rate: "-5%",
        pitch: "-2Hz",
      });
      expect(statSync(path1).size).toBe(3);
      expect(requests.length).toBe(1);
      expect(requests[0]!.path).toBe("/azure-tts");
      expect(requests[0]!.key).toBe("az-key");
      expect(requests[0]!.format).toBe("audio-24khz-96kbitrate-mono-mp3");
      expect(requests[0]!.body).toContain('xml:lang="zh-CN"');
      expect(requests[0]!.body).toContain('<voice name="zh-CN-YunxiNeural">');
      expect(requests[0]!.body).toContain('<prosody rate="-5%" pitch="-2Hz">');
      expect(requests[0]!.body).toContain("5 &gt; 3 &amp; &apos;测试&apos;");

      await engine.synthesizeToFile("5 > 3 & '测试'", { voice: "zh-CN-YunxiNeural", rate: "-5%", pitch: "-2Hz" });
      expect(requests.length).toBe(1);
    } finally {
      server.stop(true);
    }
  });

  test("validates missing key and region", async () => {
    const base = defaultConfig().tts;
    const noKey = new AzureTtsEngine({ ...base, provider: "azure", region: "eastasia" }, dir);
    await expect(noKey.synthesizeToFile("你好", { voice: base.voice, rate: "-5%" })).rejects.toThrow(/API Key/);
    const noRegion = new AzureTtsEngine({ ...base, provider: "azure", apiKey: "k" }, dir);
    await expect(noRegion.synthesizeToFile("你好", { voice: base.voice, rate: "-5%" })).rejects.toThrow(/区域/);
  });
});

describe("TtsService", () => {
  test("resolves providers from config and recreates when provider/settings change", () => {
    const service = new TtsService(dir);
    const base = defaultConfig().tts;
    expect(service.resolve({ ...base, provider: "system" })).toBeNull();

    const auto = service.resolve({ ...base, provider: "auto" });
    expect(auto?.id).toBe("edge");
    expect(service.resolve({ ...base, provider: "edge" })).toBe(auto);

    const azure = service.resolve({ ...base, provider: "azure", apiKey: "k", region: "eastasia" });
    expect(azure?.id).toBe("azure");
    expect(azure).not.toBe(auto);

    const azure2 = service.resolve({ ...base, provider: "azure", apiKey: "k2", region: "eastasia" });
    expect(azure2).not.toBe(azure);

    const openai = service.resolve({ ...base, provider: "openai" });
    expect(openai?.id).toBe("openai");
    expect(openai).toBeInstanceOf(OpenAiTtsEngine);
    const edgeAgain = service.resolve({ ...base, provider: "auto" });
    expect(edgeAgain).toBeInstanceOf(EdgeTtsEngine);
    service.close();
    expect(service.resolve({ ...base, provider: "system" })).toBeNull();
  });
});
