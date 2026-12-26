import { existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import type { Readable } from "node:stream";
import { sha1 } from "./config.ts";
import { logLine } from "./log.ts";

export interface SynthesizeOptions {
  voice: string;
  rate: string;
  pitch?: string;
  signal?: AbortSignal;
}

/** Bump when the Edge audio format changes so cached MP3s are regenerated. */
const AUDIO_CACHE_VERSION = "v2-96k";

/**
 * Edge neural TTS through msedge-tts.
 * Keeps a single WebSocket connection alive per voice and caches MP3 chunks on disk.
 */
export class EdgeTtsEngine {
  private engine: MsEdgeTTS | null = null;
  private engineVoice: string | null = null;
  private lock: Promise<void> = Promise.resolve();

  constructor(private readonly dir: string) {}

  private cachePath(voice: string, rate: string, pitch: string, text: string): string {
    return join(this.dir, `${sha1(`${AUDIO_CACHE_VERSION}|${voice}|${rate}|${pitch}|${text}`)}.mp3`);
  }

  /** Synthesize a chunk to a cached MP3 file and return its path. */
  async synthesizeToFile(text: string, opts: SynthesizeOptions): Promise<string> {
    mkdirSync(this.dir, { recursive: true });
    const path = this.cachePath(opts.voice, opts.rate, opts.pitch ?? "+0Hz", text);
    if (existsSync(path)) {
      try {
        if (statSync(path).size > 0) return path;
      } catch {
        // regenerate below
      }
    }
    return this.runExclusive(async () => {
      if (existsSync(path)) return path;
      const audio = await this.synth(text, opts);
      const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
      writeFileSync(tmp, audio, { mode: 0o600 });
      renameSync(tmp, path);
      return path;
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

  private async synth(text: string, opts: SynthesizeOptions): Promise<Buffer> {
    try {
      const engine = await this.ensureEngine(opts.voice);
      return await this.streamOnce(engine, text, opts.rate, opts.pitch ?? "+0Hz", opts.signal);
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
      await engine.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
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
