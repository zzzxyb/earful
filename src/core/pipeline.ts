import { randomUUID } from "node:crypto";
import type { EarfulConfig, EffectiveLlm } from "./config.ts";
import { StreamingSentenceChunker } from "./chunker.ts";
import { streamChat } from "./llm.ts";
import { errorMessage, logLine } from "./log.ts";
import type { PlaybackHandle, Speaker } from "./player.ts";
import { buildMessages } from "./prompt.ts";
import { AsyncQueue } from "./queue.ts";
import { extractiveScript, stripAnsi } from "./text.ts";
import type { AudioTtsProvider } from "./tts.ts";
import type { ChunkState, EarfulEvent, SessionSnapshot, SessionStatus, TtsKind, Utterance } from "./types.ts";

export interface SessionDeps {
  config: EarfulConfig;
  llm: EffectiveLlm;
  /** Active audio TTS backend; null means speak directly with the OS voice. */
  audioProvider: AudioTtsProvider | null;
  speaker: Speaker;
  emit: (event: EarfulEvent) => void;
  onFinished?: (runner: SessionRunner, status: "done" | "error" | "cancelled") => void;
}

interface TextItem {
  seq: number;
  text: string;
}

interface PlayItem {
  seq: number;
  text: string;
  audioPath?: string;
  direct?: boolean;
  tts: TtsKind;
}

export type FinishStatus = "done" | "error" | "cancelled";

/**
 * Runs one utterance end-to-end: LLM rewrite → sentence chunker → TTS → playback.
 * The three stages are decoupled by queues so the next chunk is synthesized while the
 * current one is playing, and the first sentence starts speaking as early as possible.
 */
export class SessionRunner {
  readonly snapshot: SessionSnapshot;
  private readonly abort = new AbortController();
  private paused = false;
  private skipFlag = false;
  private pauseGeneration = 0;
  private resumeWaiters: Array<() => void> = [];
  private currentHandle: PlaybackHandle | null = null;
  private currentSeq: number | null = null;
  private readonly ttsQueue = new AsyncQueue<TextItem>();
  private readonly playQueue = new AsyncQueue<PlayItem>();
  private chunker = new StreamingSentenceChunker();
  private useDirect: boolean;
  private fallbackWarned = false;
  private warnedPlayback = false;
  private hasStartedPlayback = false;
  private finished = false;
  private runPromise: Promise<void> | null = null;

  constructor(
    readonly utterance: Utterance,
    private readonly deps: SessionDeps,
    private readonly cachedScript?: string,
  ) {
    const provider = deps.config.tts.provider;
    const speakerInfo = deps.speaker.info();
    const audioProvider = deps.audioProvider;
    this.useDirect = provider === "system" || !speakerInfo.audioBackend || !audioProvider;
    const initialTts: SessionSnapshot["tts"] =
      this.useDirect || !audioProvider ? "system" : (audioProvider.id as TtsKind);
    this.snapshot = {
      id: randomUUID(),
      source: utterance.source || "cli",
      sessionId: utterance.sessionId,
      question: utterance.question,
      status: "starting",
      script: "",
      chunks: [],
      tts: initialTts,
      llm: cachedScript ? "cache" : deps.llm.enabled ? "llm" : "fallback",
      startedAt: Date.now(),
    };
  }

  get finishedAlready(): boolean {
    return this.finished;
  }

  get isAborted(): boolean {
    return this.abort.signal.aborted;
  }

  start(): void {
    if (this.runPromise) return;
    this.runPromise = this.run();
  }

  async wait(): Promise<void> {
    await this.runPromise;
  }

  snapshotCopy(): SessionSnapshot {
    return {
      ...this.snapshot,
      chunks: this.snapshot.chunks.map((c) => ({ ...c })),
    };
  }

  // ---------------------------------------------------------------- controls

  pause(): boolean {
    if (!this.runPromise || this.finished || this.paused) return false;
    if (!["starting", "summarizing", "speaking"].includes(this.snapshot.status)) return false;
    this.paused = true;
    this.pauseGeneration++;
    this.killCurrent();
    this.setStatus("paused");
    return true;
  }

  resume(): boolean {
    if (this.finished || !this.paused) return false;
    this.paused = false;
    this.wakePaused();
    this.setStatus(this.hasStartedPlayback ? "speaking" : "summarizing");
    return true;
  }

  skip(): boolean {
    if (this.finished) return false;
    if (this.currentSeq === null) return false;
    this.skipFlag = true;
    if (this.paused) {
      this.resume();
    } else {
      this.killCurrent();
    }
    return true;
  }

  stop(): void {
    if (this.finished) return;
    this.abort.abort(new Error("cancelled"));
    this.killCurrent();
    this.wakePaused();
    this.ttsQueue.close();
    this.playQueue.close();
  }

  private killCurrent(): void {
    const handle = this.currentHandle;
    this.currentHandle = null;
    if (handle) {
      try {
        handle.kill();
      } catch {
        // ignore
      }
    }
  }

  private wakePaused(): void {
    const waiters = this.resumeWaiters.splice(0);
    for (const wake of waiters) wake();
  }

  private waitForResume(): Promise<void> {
    return new Promise<void>((resolve) => this.resumeWaiters.push(resolve));
  }

  // ---------------------------------------------------------------- pipeline

  private async run(): Promise<void> {
    this.deps.emit({ type: "session:start", session: this.snapshotCopy() });
    const ttsTask = this.ttsWorker();
    const playTask = this.playerWorker();
    try {
      await this.produce();
      this.ttsQueue.close();
      await ttsTask;
      this.playQueue.close();
      await playTask;
      if (this.abort.signal.aborted) throw new Error("aborted");
      this.finish("done");
    } catch (err) {
      this.ttsQueue.close();
      this.playQueue.close();
      this.killCurrent();
      await Promise.allSettled([ttsTask, playTask]);
      if (this.abort.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
        this.finish("cancelled");
      } else {
        this.snapshot.error = errorMessage(err);
        this.finish("error");
      }
    }
  }

  private async produce(): Promise<void> {
    const { config, llm } = this.deps;
    const text = stripAnsi(this.utterance.answer).trim();
    if (!text) throw new Error("回答内容为空");

    if (this.cachedScript) {
      this.appendDelta(this.cachedScript);
    } else if (llm.enabled) {
      let produced = "";
      try {
        const messages = buildMessages({
          question: this.utterance.question,
          answer: text,
          durationSec: config.script.durationSec,
          maxAnswerChars: config.script.maxAnswerChars,
        });
        for await (const delta of streamChat(llm, messages, { signal: this.abort.signal })) {
          produced += delta;
          this.appendDelta(delta);
        }
        if (!produced.trim()) throw new Error("大模型返回了空内容");
      } catch (err) {
        if (this.abort.signal.aborted) throw err;
        logLine(`LLM failed for ${this.snapshot.source}: ${errorMessage(err)}`);
        if (produced.trim().length >= 15 && this.snapshot.chunks.length > 0) {
          this.deps.emit({
            type: "warning",
            sessionId: this.snapshot.id,
            message: "大模型响应中断，先用已经生成的部分讲解。",
          });
        } else {
          this.resetScript();
          this.snapshot.llm = "fallback";
          this.deps.emit({
            type: "warning",
            sessionId: this.snapshot.id,
            message: `大模型暂不可用，先直接帮你朗读要点：${errorMessage(err)}`,
          });
          this.appendDelta(extractiveScript(this.utterance.question, text));
        }
      }
    } else {
      this.snapshot.llm = "fallback";
      this.appendDelta(extractiveScript(this.utterance.question, text));
    }

    if (this.abort.signal.aborted) return;
    for (const chunk of this.chunker.flush()) this.pushChunk(chunk);
  }

  private resetScript(): void {
    this.snapshot.script = "";
    this.snapshot.chunks = [];
    this.chunker = new StreamingSentenceChunker();
    this.deps.emit({ type: "script:reset", sessionId: this.snapshot.id });
  }

  private appendDelta(delta: string): void {
    this.snapshot.script += delta;
    this.deps.emit({ type: "script:delta", sessionId: this.snapshot.id, delta });
    if (this.snapshot.status === "starting") this.setStatus("summarizing");
    for (const chunk of this.chunker.push(delta)) this.pushChunk(chunk);
  }

  private pushChunk(text: string): void {
    const seq = this.snapshot.chunks.length;
    this.snapshot.chunks.push({ seq, text, state: "pending" });
    this.deps.emit({ type: "chunk:add", sessionId: this.snapshot.id, seq, text });
    this.ttsQueue.push({ seq, text });
  }

  private async ttsWorker(): Promise<void> {
    const { config, audioProvider } = this.deps;
    for await (const item of this.ttsQueue) {
      if (this.abort.signal.aborted) break;
      let playItem: PlayItem;
      if (this.useDirect || !audioProvider) {
        playItem = { seq: item.seq, text: item.text, direct: true, tts: "system" };
      } else {
        try {
          const path = await audioProvider.synthesizeToFile(item.text, {
            voice: config.tts.voice,
            rate: config.tts.rate,
            pitch: config.tts.pitch,
            signal: this.abort.signal,
          });
          playItem = { seq: item.seq, text: item.text, audioPath: path, tts: audioProvider.id as TtsKind };
        } catch (err) {
          if (this.abort.signal.aborted) break;
          logLine(`${audioProvider.label} failed: ${errorMessage(err)}`);
          this.useDirect = true;
          this.snapshot.tts = "system";
          if (!this.fallbackWarned) {
            this.fallbackWarned = true;
            this.deps.emit({
              type: "warning",
              sessionId: this.snapshot.id,
              message: `${audioProvider.label}不可用，已改用系统语音：${errorMessage(err)}`,
            });
          }
          playItem = { seq: item.seq, text: item.text, direct: true, tts: "system" };
        }
      }
      if (this.abort.signal.aborted) break;
      this.playQueue.push(playItem);
    }
  }

  private async playerWorker(): Promise<void> {
    const { speaker } = this.deps;
    for await (const item of this.playQueue) {
      while (true) {
        if (this.abort.signal.aborted) return;
        if (this.paused) {
          await this.waitForResume();
          continue;
        }
        if (this.skipFlag) {
          this.skipFlag = false;
          this.markChunk(item.seq, "skipped");
          this.deps.emit({ type: "chunk:skip", sessionId: this.snapshot.id, seq: item.seq });
          this.currentSeq = null;
          break;
        }

        this.currentSeq = item.seq;
        this.hasStartedPlayback = true;
        this.markChunk(item.seq, "speaking");
        this.deps.emit({ type: "chunk:start", sessionId: this.snapshot.id, seq: item.seq });
        this.setStatus("speaking");

        const handle = item.audioPath ? speaker.playAudioFile(item.audioPath) : speaker.speakDirect(item.text);
        const generation = this.pauseGeneration;
        this.currentHandle = handle;
        const result = await handle.done;
        this.currentHandle = null;

        if (this.abort.signal.aborted) return;
        if (this.skipFlag) {
          this.skipFlag = false;
          this.markChunk(item.seq, "skipped");
          this.deps.emit({ type: "chunk:skip", sessionId: this.snapshot.id, seq: item.seq });
          this.currentSeq = null;
          break;
        }
        if (this.paused || generation !== this.pauseGeneration) continue; // killed by pause: replay after resume
        if (result.error && !this.warnedPlayback) {
          this.warnedPlayback = true;
          this.deps.emit({
            type: "warning",
            sessionId: this.snapshot.id,
            message: `音频播放失败：${result.error}`,
          });
        }
        this.markChunk(item.seq, "done");
        this.deps.emit({ type: "chunk:end", sessionId: this.snapshot.id, seq: item.seq });
        this.currentSeq = null;
        break;
      }
    }
  }

  private markChunk(seq: number, state: ChunkState): void {
    const chunk = this.snapshot.chunks[seq];
    if (chunk) chunk.state = state;
  }

  private setStatus(status: SessionStatus): void {
    if (this.finished) return;
    if (this.snapshot.status === status) return;
    this.snapshot.status = status;
    this.deps.emit({ type: "status", sessionId: this.snapshot.id, status });
  }

  private finish(status: FinishStatus): void {
    if (this.finished) return;
    this.finished = true;
    this.snapshot.finishedAt = Date.now();
    this.snapshot.status = status;
    if (status === "done") {
      this.deps.emit({ type: "session:done", sessionId: this.snapshot.id, snapshot: this.snapshotCopy() });
    } else if (status === "cancelled") {
      this.deps.emit({ type: "session:cancelled", sessionId: this.snapshot.id });
    } else {
      this.deps.emit({
        type: "session:error",
        sessionId: this.snapshot.id,
        message: this.snapshot.error || "未知错误",
      });
    }
    this.deps.onFinished?.(this, status);
  }
}
