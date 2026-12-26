import { existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import type { Readable } from "node:stream";
import { sha1, type EarfulConfig, type TtsProvider } from "./config.ts";
import { logLine } from "./log.ts";

export interface SynthesizeOptions {
  voice: string;
  rate: string;
  pitch?: string;
  signal?: AbortSignal;
}

/** A pluggable TTS backend that turns text into a cached audio file. */
export interface AudioTtsProvider {
  readonly id: string;
  readonly label: string;
  synthesizeToFile(text: string, opts: SynthesizeOptions): Promise<string>;
  close(): void;
}

/** Resolves the configured TTS backend (null means "speak with the OS voice directly"). */
export interface TtsResolver {
  resolve(tts: EarfulConfig["tts"]): AudioTtsProvider | null;
  close(): void;
}

export type AudioProviderId = "edge" | "openai" | "azure";

/** Bump when cache naming changes so stale audio files are not reused. */
const AUDIO_CACHE_VERSION = "v3";

function audioCachePath(dir: string, id: string, parts: string[], ext = "mp3"): string {
  mkdirSync(dir, { recursive: true });
  const hash = sha1([AUDIO_CACHE_VERSION, id, ...parts].join("|"));
  return join(dir, `${id}-${hash}.${ext}`);
}

function hasNonEmptyFile(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).size > 0;
  } catch {
    return false;
  }
}

async function synthesizeCached(
  path: string,
  _signal: AbortSignal | undefined,
  synth: () => Promise<Buffer>,
): Promise<string> {
  if (hasNonEmptyFile(path)) return path;
  const audio = await synth();
  if (!audio || audio.length === 0) throw new Error("TTS 没有返回音频");
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, audio, { mode: 0o600 });
  renameSync(tmp, path);
  return path;
}

function combineSignal(
  signal: AbortSignal | undefined,
  timeoutMs: number,
): { signal: AbortSignal; cleanup: () => void; timedOut: () => boolean } {
  const controller = new AbortController();
  let timedOutFlag = false;
  const timer = setTimeout(() => {
    timedOutFlag = true;
    controller.abort(new Error("TTS 请求超时"));
  }, timeoutMs);
  const onAbort = () => controller.abort(signal?.reason ?? new Error("aborted"));
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    },
    timedOut: () => timedOutFlag,
  };
}

async function fetchAudio(url: string, init: RequestInit, signal: AbortSignal | undefined, timeoutMs = 30_000): Promise<Buffer> {
  const combined = combineSignal(signal, timeoutMs);
  try {
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: combined.signal });
    } catch (err) {
      if (signal?.aborted) throw err;
      if (combined.timedOut()) throw new Error("TTS 请求超时");
      throw new Error(`无法连接 TTS 服务：${err instanceof Error ? err.message : String(err)}`);
    }
    if (!res.ok) {
      let detail = "";
      try {
        detail = (await res.text()).slice(0, 300).replace(/\s+/g, " ");
      } catch {
        // ignore
      }
      throw new Error(`TTS 请求失败：HTTP ${res.status}${detail ? " · " + detail : ""}`);
    }
    return Buffer.from(await res.arrayBuffer());
  } finally {
    combined.cleanup();
  }
}

function parsePercentRate(rate: string): number | null {
  const m = /^([+-]?\d+)%$/.exec(rate.trim());
  if (!m) return null;
  const pct = Number(m[1]);
  return Number.isFinite(pct) ? pct : null;
}

// ---------------------------------------------------------------- Edge TTS

const EDGE_FORMAT = OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3;

/**
 * Edge neural TTS through msedge-tts (free, no API key, requires network).
 * Keeps a single WebSocket connection alive per voice and caches 96kbps MP3 chunks on disk.
 */
export class EdgeTtsEngine implements AudioTtsProvider {
  readonly id = "edge";
  readonly label = "Edge 神经网络语音";
  private engine: MsEdgeTTS | null = null;
  private engineVoice: string | null = null;
  private lock: Promise<void> = Promise.resolve();

  constructor(private readonly dir: string) {}

  async synthesizeToFile(text: string, opts: SynthesizeOptions): Promise<string> {
    const pitch = opts.pitch ?? "+0Hz";
    const path = audioCachePath(this.dir, "edge", ["96k-v2", opts.voice, opts.rate, pitch, text]);
    if (hasNonEmptyFile(path)) return path;
    return this.runExclusive(async () => {
      if (hasNonEmptyFile(path)) return path;
      return synthesizeCached(path, opts.signal, () => this.synth(text, opts.voice, opts.rate, pitch, opts.signal));
    });
  }

  private runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.lock.then(fn, fn);
    this.lock = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async synth(text: string, voice: string, rate: string, pitch: string, signal?: AbortSignal): Promise<Buffer> {
    try {
      const engine = await this.ensureEngine(voice);
      return await this.streamOnce(engine, text, rate, pitch, signal);
    } catch (err) {
      this.close();
      throw err;
    }
  }

  private async ensureEngine(voice: string): Promise<MsEdgeTTS> {
    if (this.engine && this.engineVoice === voice) return this.engine;
    this.close();
    const engine = new MsEdgeTTS({ connectionTimeoutMs: 10_000, synthesisTimeoutMs: 25_000 });
    try {
      // 96kbps MP3 sounds noticeably clearer than the 48kbps default.
      await engine.setMetadata(voice, EDGE_FORMAT);
    } catch (err) {
      try {
        engine.close();
      } catch {
        // ignore
      }
      throw err;
    }
    this.engine = engine;
    this.engineVoice = voice;
    return engine;
  }

  private streamOnce(engine: MsEdgeTTS, text: string, rate: string, pitch: string, signal?: AbortSignal): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      let settled = false;
      const chunks: Buffer[] = [];
      let stream: Readable;
      try {
        const options: { rate?: string; pitch?: string } = {};
        if (rate && rate !== "+0%") options.rate = rate;
        if (pitch && pitch !== "+0Hz") options.pitch = pitch;
        const prosody = options.rate || options.pitch ? options : undefined;
        stream = engine.toStream(text, prosody as never).audioStream;
      } catch (err) {
        reject(err);
        return;
      }

      const onAbort = () => {
        try {
          stream.destroy();
        } catch {
          // ignore
        }
        finish(() => reject(new Error("aborted")));
      };

      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", onAbort);
        fn();
      };

      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener("abort", onAbort, { once: true });

      stream.on("data", (chunk: Buffer | Uint8Array | string) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      stream.on("error", (err: Error) => finish(() => reject(err)));
      stream.on("end", () => {
        finish(() => {
          const buf = Buffer.concat(chunks);
          if (buf.length === 0) reject(new Error("Edge TTS 没有返回音频"));
          else resolve(buf);
        });
      });
      stream.on("close", () => {
        if (settled) return;
        const buf = Buffer.concat(chunks);
        finish(() => {
          if (buf.length > 0) resolve(buf);
          else reject(new Error("Edge TTS 连接提前关闭"));
        });
      });
    });
  }

  close(): void {
    if (this.engine) {
      try {
        this.engine.close();
      } catch {
        // ignore
      }
    }
    this.engine = null;
    this.engineVoice = null;
  }
}

// ---------------------------------------------------------------- OpenAI-compatible TTS

export const OPENAI_TTS_DEFAULT_MODEL = "gpt-4o-mini-tts";
export const OPENAI_TTS_DEFAULT_VOICE = "alloy";

/**
 * OpenAI-compatible /audio/speech provider (OpenAI tts-1 / tts-1-hd / gpt-4o-mini-tts,
 * or any compatible endpoint). Uses tts.apiKey, falling back to OPENAI_API_KEY.
 */
export class OpenAiTtsEngine implements AudioTtsProvider {
  readonly id = "openai";
  readonly label = "OpenAI TTS";

  constructor(
    private readonly tts: EarfulConfig["tts"],
    private readonly dir: string,
  ) {}

  private apiKey(): string {
    return this.tts.apiKey || process.env.EARFUL_TTS_API_KEY || process.env.OPENAI_API_KEY || "";
  }

  async synthesizeToFile(text: string, opts: SynthesizeOptions): Promise<string> {
    const apiKey = this.apiKey();
    if (!apiKey) {
      throw new Error("未配置 OpenAI TTS 的 API Key（earful config set tts.apiKey <key>，或环境变量 OPENAI_API_KEY）");
    }
    const baseUrl = (this.tts.baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
    const model = this.tts.model || OPENAI_TTS_DEFAULT_MODEL;
    // OpenAI voices are plain names like alloy/coral/nova; fall back if an Edge voice is still configured.
    const voice = !opts.voice || /Neural$/i.test(opts.voice) ? OPENAI_TTS_DEFAULT_VOICE : opts.voice;
    const pct = parsePercentRate(opts.rate);
    const speed = pct === null ? 1 : Math.min(4, Math.max(0.25, 1 + pct / 100));
    const useSpeed = model.startsWith("tts-1") && speed !== 1;
    const path = audioCachePath(this.dir, "openai", [model, voice, useSpeed ? String(speed) : "1", text]);

    return synthesizeCached(path, opts.signal, async () => {
      const body: Record<string, unknown> = {
        model,
        input: text,
        voice,
        response_format: "mp3",
      };
      if (useSpeed) body.speed = speed;
      if (model.includes("gpt-4o-mini-tts")) {
        body.instructions = "Speak like a warm, patient teacher explaining to a student in a natural, conversational tone.";
      }
      return fetchAudio(
        `${baseUrl}/audio/speech`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(body),
        },
        opts.signal,
      );
    });
  }

  close(): void {}
}

// ---------------------------------------------------------------- Azure Speech

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Azure AI Speech REST API (official voices, stable quality). Requires tts.apiKey and tts.region
 * (e.g. eastasia, southeastasia, westus). Outputs 24kHz 96kbps MP3.
 */
export class AzureTtsEngine implements AudioTtsProvider {
  readonly id = "azure";
  readonly label = "Azure 语音服务";

  constructor(
    private readonly tts: EarfulConfig["tts"],
    private readonly dir: string,
  ) {}

  private apiKey(): string {
    return this.tts.apiKey || process.env.EARFUL_TTS_API_KEY || process.env.AZURE_SPEECH_KEY || "";
  }

  private region(): string {
    return (this.tts.region || process.env.AZURE_SPEECH_REGION || "").trim();
  }

  async synthesizeToFile(text: string, opts: SynthesizeOptions): Promise<string> {
    const apiKey = this.apiKey();
    if (!apiKey) {
      throw new Error("未配置 Azure 语音的 API Key（earful config set tts.apiKey <key>）");
    }
    const region = this.region();
    if (!region || !/^[a-z0-9-]+$/i.test(region)) {
      throw new Error("未配置或无效的 Azure 语音区域（earful config set tts.region eastasia）");
    }
    const voice = opts.voice || "zh-CN-XiaoxiaoNeural";
    const pitch = opts.pitch ?? "+0Hz";
    const langMatch = /^([a-z]{2,3}-[A-Z]{2})/i.exec(voice);
    const lang = langMatch ? langMatch[1]! : "zh-CN";
    const path = audioCachePath(this.dir, "azure", [voice, opts.rate, pitch, text]);
    // EARFUL_AZURE_ENDPOINT allows custom/sovereign endpoints and local testing.
    const endpoint = process.env.EARFUL_AZURE_ENDPOINT || `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`;

    return synthesizeCached(path, opts.signal, async () => {
      const ssml =
        `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${xmlEscape(lang)}">` +
        `<voice name="${xmlEscape(voice)}">` +
        `<prosody rate="${xmlEscape(opts.rate)}" pitch="${xmlEscape(pitch)}">${xmlEscape(text)}</prosody>` +
        `</voice></speak>`;
      return fetchAudio(
        endpoint,
        {
          method: "POST",
          headers: {
            "Ocp-Apim-Subscription-Key": apiKey,
            "Content-Type": "application/ssml+xml",
            "X-Microsoft-OutputFormat": "audio-24khz-96kbitrate-mono-mp3",
            "User-Agent": "earful",
          },
          body: ssml,
        },
        opts.signal,
      );
    });
  }

  close(): void {}
}

// ---------------------------------------------------------------- registry / service

export function resolveAudioProviderId(provider: TtsProvider): AudioProviderId | null {
  if (provider === "system") return null;
  if (provider === "auto" || provider === "edge") return "edge";
  return provider;
}

export function createAudioTtsProvider(id: AudioProviderId, tts: EarfulConfig["tts"], dir: string): AudioTtsProvider {
  switch (id) {
    case "edge":
      return new EdgeTtsEngine(dir);
    case "openai":
      return new OpenAiTtsEngine(tts, dir);
    case "azure":
      return new AzureTtsEngine(tts, dir);
  }
}

/**
 * Owns the active audio provider instance and recreates it when relevant config changes
 * (e.g. after config hot reload), keeping long-lived connections like Edge's WebSocket alive.
 */
export class TtsService implements TtsResolver {
  private current: AudioTtsProvider | null = null;
  private key = "";

  constructor(private readonly dir: string) {}

  resolve(tts: EarfulConfig["tts"]): AudioTtsProvider | null {
    const id = resolveAudioProviderId(tts.provider);
    if (!id) {
      this.close();
      return null;
    }
    const key = [id, tts.baseUrl, tts.model, tts.region, sha1(tts.apiKey)].join("|");
    if (this.current && this.current.id === id && this.key === key) return this.current;
    this.close();
    this.current = createAudioTtsProvider(id, tts, this.dir);
    this.key = key;
    return this.current;
  }

  close(): void {
    if (this.current) {
      try {
        this.current.close();
      } catch {
        // ignore
      }
    }
    this.current = null;
    this.key = "";
  }
}

/** Remove cached audio files beyond `maxFiles`, oldest first. Best effort. */
export function pruneAudioCache(dir: string, maxFiles = 400): void {
  try {
    const entries = readdirSync(dir)
      .filter((name) => name.endsWith(".mp3"))
      .map((name) => {
        const path = join(dir, name);
        return { path, mtime: statSync(path).mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);
    for (const entry of entries.slice(maxFiles)) {
      try {
        unlinkSync(entry.path);
      } catch {
        // ignore
      }
    }
  } catch (err) {
    logLine(`pruneAudioCache failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}
