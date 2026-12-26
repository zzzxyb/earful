import { existsSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { installClaudeAgent, installCodexAgent, uninstallClaudeAgent, uninstallCodexAgent } from "./agent-actions.ts";
import { disableAutostart, enableAutostart } from "./autostart.ts";
import {
  audioCacheDir,
  cacheDir,
  configPath,
  effectiveLlm,
  earfulHome,
  ensureDir,
  ensureToken,
  historyPath,
  lastUtterancePath,
  loadConfig,
  pidPath,
  saveConfig,
  type EarfulConfig,
} from "./core/config.ts";
import { healthCheck } from "./client.ts";
import { streamChat } from "./core/llm.ts";
import { createAudioTtsProvider, resolveAudioProviderId, type AudioTtsProvider } from "./core/tts.ts";
import { applySetupConfigPatch, getSetupStatus, type SetupConfigPatch, type SetupStatus } from "./setup-service.ts";
import { startTray, stopTray } from "./tray/index.ts";
import { readScriptCache, scriptCacheKey, writeScriptCache } from "./core/cache.ts";
import { readClipboard } from "./core/clipboard.ts";
import { errorMessage, logLine } from "./core/log.ts";
import { SessionRunner } from "./core/pipeline.ts";
import { SystemSpeaker, type Speaker } from "./core/player.ts";
import { PROMPT_VERSION } from "./core/prompt.ts";
import { answerHash, normalizeForHash } from "./core/text.ts";
import { pruneAudioCache, TtsService, type TtsResolver } from "./core/tts.ts";
import type {
  ControlAction,
  EarfulEvent,
  HistoryItem,
  RecentSummary,
  SessionSnapshot,
  Utterance,
} from "./core/types.ts";
import { HUD_HTML } from "./hud/assets.ts";
import { SETUP_HTML } from "./hud/setup-assets.ts";
import { ClipboardWatcher } from "./integrations/clipboard-watch.ts";
import { createOrcaWatcher, type OrcaWatcher } from "./integrations/orca-watch.ts";
import { NAME, VERSION } from "./version.ts";

export interface EnqueueResult {
  sessionId: string | null;
  deduped: boolean;
  cached: boolean;
}

export interface DaemonOptions {
  config?: EarfulConfig;
  token?: string;
  noWatchers?: boolean;
  /** Test seams: override the speaker / TTS service. */
  speaker?: Speaker;
  ttsService?: TtsResolver;
}

export interface DaemonStatusPayload {
  current: SessionSnapshot | null;
  recent: RecentSummary[];
  config: {
    ttsProvider: string;
    llmEnabled: boolean;
    llmModel: string;
    llmProvider: string;
    llmBaseUrl: string;
    orcaWatcher: boolean;
    clipboardWatch: boolean;
  };
}

const encoder = new TextEncoder();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export class EarfulDaemon {
  private config: EarfulConfig;
  private configMtime = -1;
  private readonly token: string;
  private readonly tts: TtsResolver;
  private readonly speaker: Speaker;
  private server: { stop(closeActiveConnections?: boolean): void } | null = null;
  private current: SessionRunner | null = null;
  private lastUtterance: Utterance | null = null;
  private history: HistoryItem[] = [];
  private recentHashes: Array<{ hash: string; at: number }> = [];
  private readonly sseClients = new Set<ReadableStreamDefaultController<Uint8Array>>();
  private orcaWatcher: OrcaWatcher | null = null;
  private orcaWatcherPollMs: number | null = null;
  private clipboardWatcher: ClipboardWatcher | null = null;
  private clipboardWatcherKey: string | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private readonly startedAt = Date.now();
  private readonly noWatchers: boolean;

  constructor(opts: DaemonOptions = {}) {
    this.config = opts.config ?? loadConfig();
    this.configMtime = this.readConfigMtime();
    this.token = opts.token ?? ensureToken();
    this.tts = opts.ttsService ?? new TtsService(audioCacheDir());
    this.speaker = opts.speaker ?? new SystemSpeaker();
    this.noWatchers = Boolean(opts.noWatchers);
    this.loadHistory();
    this.loadLastUtterance();
  }

  private readConfigMtime(): number {
    try {
      const path = configPath();
      return existsSync(path) ? statSync(path).mtimeMs : 0;
    } catch {
      return 0;
    }
  }

  /**
   * Reload ~/.earful/config.json when it changed on disk.
   * LLM/TTS/script/cache settings apply to the next utterance automatically;
   * the Orca watcher is started/stopped/restarted to match the new config.
   */
  reloadConfigIfChanged(): boolean {
    const mtime = this.readConfigMtime();
    if (mtime === this.configMtime) return false;
    this.configMtime = mtime;
    try {
      this.config = loadConfig();
      logLine("config reloaded");
    } catch (err) {
      logLine(`config reload failed: ${errorMessage(err)}`);
      return false;
    }
    this.syncWatchers();
    return true;
  }

  private syncWatchers(): void {
    this.syncOrcaWatcher();
    this.syncClipboardWatcher();
  }

  private refreshConfigFromDisk(): void {
    try {
      this.config = loadConfig();
      this.configMtime = this.readConfigMtime();
    } catch (err) {
      logLine(`config refresh failed: ${errorMessage(err)}`);
    }
    this.syncWatchers();
  }

  private saveAndRefresh(config: EarfulConfig): void {
    saveConfig(config);
    this.refreshConfigFromDisk();
  }

  // ---------------------------------------------------------------- web setup

  setupStatus(): SetupStatus {
    this.reloadConfigIfChanged();
    return getSetupStatus(this.config, { clipboardWatching: Boolean(this.clipboardWatcher) });
  }

  applySetupConfig(patch: SetupConfigPatch): { ok: boolean; errors: string[]; status: SetupStatus } {
    this.reloadConfigIfChanged();
    const res = applySetupConfigPatch(this.config, patch);
    if (res.errors.length > 0) {
      return {
        ok: false,
        errors: res.errors,
        status: getSetupStatus(this.config, { clipboardWatching: Boolean(this.clipboardWatcher) }),
      };
    }
    if (res.changed) {
      try {
        this.saveAndRefresh(res.config);
      } catch (err) {
        return { ok: false, errors: [`保存配置失败：${errorMessage(err)}`], status: this.setupStatus() };
      }
    }
    return { ok: true, errors: [], status: this.setupStatus() };
  }

  setupSetAgent(agent: string, enabled: boolean): { ok: boolean; message: string; status: SetupStatus } {
    let result: { ok: boolean; message: string };
    if (agent === "claude-code") {
      result = enabled ? installClaudeAgent() : uninstallClaudeAgent();
    } else if (agent === "codex") {
      result = enabled ? installCodexAgent() : uninstallCodexAgent();
    } else if (agent === "orca") {
      this.reloadConfigIfChanged();
      const next = JSON.parse(JSON.stringify(this.config)) as EarfulConfig;
      next.adapters.orca = enabled;
      try {
        this.saveAndRefresh(next);
        result = { ok: true, message: enabled ? "已开启 Orca 自动监听" : "已关闭 Orca 自动监听" };
      } catch (err) {
        result = { ok: false, message: `保存配置失败：${errorMessage(err)}` };
      }
    } else {
      result = { ok: false, message: `未知 agent：${agent}` };
    }
    return { ...result, status: this.setupStatus() };
  }

  async setupLlmTest(): Promise<{ ok: boolean; message: string }> {
    this.reloadConfigIfChanged();
    const llm = effectiveLlm(this.config);
    if (!llm.enabled) return { ok: false, message: "还没有配置可用的大模型 Key" };
    try {
      let reply = "";
      for await (const delta of streamChat(llm, [{ role: "user", content: "请只回复两个字母：OK" }], { maxTokens: 16, timeoutMs: 20_000 })) {
        reply += delta;
        if (reply.trim().length > 0) break;
      }
      if (!reply.trim()) return { ok: false, message: "模型没有返回内容" };
      return { ok: true, message: `连接成功：${llm.provider} · ${llm.model}` };
    } catch (err) {
      return { ok: false, message: `连接失败：${errorMessage(err)}` };
    }
  }

  async setupTtsPreview(): Promise<{ ok: true; audio: Buffer } | { ok: false; error: string }> {
    this.reloadConfigIfChanged();
    const providerId = resolveAudioProviderId(this.config.tts.provider);
    if (!providerId) {
      return { ok: false, error: "系统语音无法在浏览器中试听；保存后点「说一句试试」用本机语音播放" };
    }
    let provider: AudioTtsProvider | null = null;
    try {
      provider = createAudioTtsProvider(providerId, this.config.tts, audioCacheDir());
      const sample = "你好，这是试听效果。接下来我会用老师讲课的方式，把 AI 的长回答讲给你听。";
      const path = await provider.synthesizeToFile(sample, {
        voice: this.config.tts.voice,
        rate: this.config.tts.rate,
        pitch: this.config.tts.pitch,
      });
      return { ok: true, audio: readFileSync(path) };
    } catch (err) {
      return { ok: false, error: `试听合成失败：${errorMessage(err)}` };
    } finally {
      try {
        provider?.close();
      } catch {
        // ignore
      }
    }
  }

  setupTestSpeak(text?: string): EnqueueResult {
    const answer =
      typeof text === "string" && text.trim()
        ? text.trim()
        : "配置成功。接下来在 Orca、Claude Code 或 Codex 里正常提问，回答结束后我会自动把回答讲给你听。";
    return this.enqueue({ answer, question: "Earful 配置好了吗？", source: "setup", force: true });
  }

  setupSetAutostart(enabled: boolean): { ok: boolean; message: string; status: SetupStatus } {
    const res = enabled ? enableAutostart() : disableAutostart();
    return { ...res, status: this.setupStatus() };
  }

  async setupTray(action: string): Promise<{ ok: boolean; message: string; status: SetupStatus }> {
    let res: { ok: boolean; message: string };
    if (action === "stop") {
      const stopped = stopTray();
      res = { ok: true, message: stopped ? "已退出菜单栏/托盘助手" : "菜单栏/托盘助手没有在运行" };
    } else if (action === "start") {
      res = await startTray();
    } else {
      res = { ok: false, message: `未知操作：${action}` };
    }
    return { ...res, status: this.setupStatus() };
  }

  private syncClipboardWatcher(): void {
    // On Windows the tray helper owns clipboard watching (Get-Clipboard via PowerShell
    // is too expensive to spawn on every poll); on macOS/Linux the daemon polls directly.
    const want = !this.noWatchers && this.config.clipboard.watch && process.platform !== "win32";
    const key = `${this.config.clipboard.pollMs}|${this.config.clipboard.minChars}`;
    if (!want) {
      if (this.clipboardWatcher) {
        this.clipboardWatcher.stop();
        this.clipboardWatcher = null;
        this.clipboardWatcherKey = null;
        logLine("clipboard watcher stopped");
      }
      return;
    }
    if (this.clipboardWatcher && this.clipboardWatcherKey === key) return;
    if (this.clipboardWatcher) {
      this.clipboardWatcher.stop();
      this.clipboardWatcher = null;
    }
    const watcher = new ClipboardWatcher({
      pollMs: this.config.clipboard.pollMs,
      minChars: this.config.clipboard.minChars,
      readClipboard,
      onText: (text) => {
        try {
          this.reloadConfigIfChanged();
          this.enqueue({ answer: text, source: "clipboard" });
        } catch (err) {
          logLine(`enqueue from clipboard failed: ${errorMessage(err)}`);
        }
      },
    });
    watcher.start();
    this.clipboardWatcher = watcher;
    this.clipboardWatcherKey = key;
    logLine(`clipboard watcher started (poll ${this.config.clipboard.pollMs}ms, minChars ${this.config.clipboard.minChars})`);
  }

  private syncOrcaWatcher(): void {
    const want = !this.noWatchers && this.config.adapters.orca;
    const pollMs = this.config.adapters.orcaPollMs;
    if (!want) {
      if (this.orcaWatcher) {
        this.orcaWatcher.stop();
        this.orcaWatcher = null;
        this.orcaWatcherPollMs = null;
        logLine("orca watcher stopped");
      }
      return;
    }
    if (this.orcaWatcher && this.orcaWatcherPollMs === pollMs) return;
    if (this.orcaWatcher) {
      this.orcaWatcher.stop();
      this.orcaWatcher = null;
      this.orcaWatcherPollMs = null;
    }
    const watcher = createOrcaWatcher({
      pollMs,
      onUtterance: (utterance) => {
        try {
          this.reloadConfigIfChanged();
          this.enqueue(utterance);
        } catch (err) {
          logLine(`enqueue from orca failed: ${errorMessage(err)}`);
        }
      },
    });
    if (watcher) {
      this.orcaWatcher = watcher;
      this.orcaWatcherPollMs = pollMs;
      watcher.start();
      logLine(`orca watcher started (poll ${pollMs}ms)`);
    } else {
      logLine("orca CLI not found; orca watcher disabled");
    }
  }

  private loadLastUtterance(): void {
    try {
      const path = lastUtterancePath();
      if (!existsSync(path)) return;
      const parsed = JSON.parse(readFileSync(path, "utf8")) as Partial<Utterance>;
      if (parsed && typeof parsed.answer === "string" && parsed.answer.trim()) {
        this.lastUtterance = {
          question: typeof parsed.question === "string" ? parsed.question : undefined,
          answer: parsed.answer,
          source: typeof parsed.source === "string" ? parsed.source : "cli",
          sessionId: typeof parsed.sessionId === "string" ? parsed.sessionId : undefined,
        };
      }
    } catch {
      // ignore corrupt last.json
    }
  }

  private saveLastUtterance(): void {
    try {
      ensureDir(earfulHome());
      writeFileSync(lastUtterancePath(), JSON.stringify(this.lastUtterance, null, 2), { mode: 0o600 });
    } catch {
      // best effort
    }
  }

  // ---------------------------------------------------------------- lifecycle

  async start(port: number = this.config.daemon.port): Promise<void> {
    ensureDir(earfulHome());
    ensureDir(cacheDir());
    this.server = Bun.serve({
      hostname: "127.0.0.1",
      port,
      idleTimeout: 120,
      fetch: (req) => this.handleRequest(req),
    });
    try {
      writeFileSync(pidPath(), String(process.pid));
    } catch {
      // ignore
    }
    this.heartbeat = setInterval(() => {
      for (const controller of this.sseClients) {
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          this.sseClients.delete(controller);
        }
      }
    }, 15_000);
    this.heartbeat.unref?.();

    this.syncWatchers();
    logLine(`daemon listening on 127.0.0.1:${port} (pid ${process.pid})`);
  }

  stop(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    this.orcaWatcher?.stop();
    this.orcaWatcher = null;
    this.orcaWatcherPollMs = null;
    this.clipboardWatcher?.stop();
    this.clipboardWatcher = null;
    this.clipboardWatcherKey = null;
    try {
      this.current?.stop();
    } catch {
      // ignore
    }
    try {
      this.server?.stop(true);
    } catch {
      // ignore
    }
    this.server = null;
    this.tts.close();
    for (const controller of this.sseClients) {
      try {
        controller.close();
      } catch {
        // ignore
      }
    }
    this.sseClients.clear();
    try {
      if (existsSync(pidPath()) && readFileSync(pidPath(), "utf8").trim() === String(process.pid)) {
        unlinkSync(pidPath());
      }
    } catch {
      // ignore
    }
    logLine("daemon stopped");
  }

  // ---------------------------------------------------------------- history

  private loadHistory(): void {
    try {
      const path = historyPath();
      if (!existsSync(path)) return;
      const parsed = JSON.parse(readFileSync(path, "utf8")) as unknown;
      if (Array.isArray(parsed)) this.history = parsed.filter((h) => h && typeof h === "object").slice(-30);
    } catch {
      this.history = [];
    }
  }

  private saveHistory(): void {
    try {
      ensureDir(earfulHome());
      writeFileSync(historyPath(), JSON.stringify(this.history, null, 2), { mode: 0o600 });
    } catch (err) {
      logLine(`saveHistory failed: ${errorMessage(err)}`);
    }
  }

  private recentSummaries(): RecentSummary[] {
    return this.history.slice(-10).map((h) => ({
      id: h.id,
      source: h.source,
      question: h.question,
      script: h.script,
      status: h.status,
      startedAt: h.startedAt,
      finishedAt: h.finishedAt,
    }));
  }

  // ---------------------------------------------------------------- events

  private emit(event: EarfulEvent): void {
    const payload = encoder.encode(`data: ${JSON.stringify(event)}\n\n`);
    for (const controller of this.sseClients) {
      try {
        controller.enqueue(payload);
      } catch {
        this.sseClients.delete(controller);
      }
    }
  }

  private snapshotEvent(): EarfulEvent {
    return {
      type: "snapshot",
      current: this.current ? this.current.snapshotCopy() : null,
      recent: this.recentSummaries(),
    };
  }

  // ---------------------------------------------------------------- core actions

  enqueue(utterance: Utterance): EnqueueResult {
    this.reloadConfigIfChanged();
    const answer = typeof utterance?.answer === "string" ? utterance.answer : "";
    if (!answer.trim()) throw new Error("回答内容为空");
    const question =
      typeof utterance.question === "string" && utterance.question.trim() ? utterance.question.trim() : undefined;
    const clean: Utterance = {
      question,
      answer,
      source: (typeof utterance.source === "string" && utterance.source.trim()) || "cli",
      sessionId: utterance.sessionId,
      force: Boolean(utterance.force),
      useCache: Boolean(utterance.useCache),
      noCache: Boolean(utterance.noCache),
    };
    const hash = answerHash(answer);
    const now = Date.now();
    const windowMs = this.config.playback.dedupeWindowSec * 1000;

    this.recentHashes = this.recentHashes.filter((r) => now - r.at < Math.max(windowMs, 600_000));
    if (!clean.force && windowMs > 0) {
      const dup = this.recentHashes.find((r) => r.hash === hash);
      if (dup) return { sessionId: this.current?.snapshot.id ?? null, deduped: true, cached: false };
    }
    this.recentHashes.push({ hash, at: now });

    if (this.current && !this.current.finishedAlready) {
      this.current.stop();
    }
    this.lastUtterance = {
      question: clean.question,
      answer: clean.answer,
      source: clean.source,
      sessionId: clean.sessionId,
    };
    this.saveLastUtterance();

    const llm = effectiveLlm(this.config);
    let cachedScript: string | undefined;
    let cacheKey: string | null = null;
    if (this.config.cache.enabled && !clean.noCache) {
      cacheKey = scriptCacheKey([
        hash,
        normalizeForHash(question ?? ""),
        llm.enabled ? llm.baseUrl : "fallback",
        llm.enabled ? llm.model : "",
        String(this.config.script.durationSec),
        String(PROMPT_VERSION),
      ]);
      const entry = readScriptCache(cacheKey);
      const model = llm.enabled ? llm.model : "fallback";
      if (entry && entry.model === model) {
        const ttlMs = this.config.cache.scriptTtlDays * 24 * 3600 * 1000;
        const fresh = clean.useCache || Date.now() - entry.createdAt <= ttlMs;
        if (fresh && entry.script.trim()) cachedScript = entry.script;
      }
    }

    const audioProvider = this.tts.resolve(this.config.tts);
    const runner = new SessionRunner(
      clean,
      {
        config: this.config,
        llm,
        audioProvider,
        speaker: this.speaker,
        emit: (event) => this.emit(event),
        onFinished: (r, status) => this.handleFinished(r, status, { hash, cacheKey, model: llm.enabled ? llm.model : "fallback" }),
      },
      cachedScript,
    );
    this.current = runner;
    runner.start();
    return { sessionId: runner.snapshot.id, deduped: false, cached: Boolean(cachedScript) };
  }

  private handleFinished(
    runner: SessionRunner,
    status: "done" | "error" | "cancelled",
    meta: { hash: string; cacheKey: string | null; model: string },
  ): void {
    if (status !== "done") return;
    const snap = runner.snapshotCopy();
    if (!snap.script.trim()) return;
    // Replays and cache hits should not create duplicate history entries.
    if (snap.llm === "cache" && this.history.some((h) => h.answerHash === meta.hash)) return;
    const item: HistoryItem = {
      id: snap.id,
      source: snap.source,
      sessionId: snap.sessionId,
      question: snap.question,
      script: snap.script,
      status: "done",
      startedAt: snap.startedAt,
      finishedAt: snap.finishedAt,
      answerHash: meta.hash,
      tts: snap.tts,
      llm: snap.llm,
    };
    this.history.push(item);
    if (this.history.length > 30) this.history = this.history.slice(-30);
    this.saveHistory();
    if (this.config.cache.enabled && meta.cacheKey) {
      writeScriptCache(meta.cacheKey, {
        script: snap.script,
        question: snap.question,
        createdAt: Date.now(),
        model: meta.model,
      });
    }
    pruneAudioCache(audioCacheDir());
  }

  control(action: ControlAction): { action: ControlAction; result?: EnqueueResult } {
    if (action === "replay") {
      if (!this.lastUtterance) throw new Error("还没有可以重听的内容");
      const result = this.enqueue({ ...this.lastUtterance, force: true, useCache: true });
      return { action, result };
    }
    const cur = this.current;
    if (!cur || cur.finishedAlready) throw new Error("当前没有正在讲解的内容");
    let ok = false;
    switch (action) {
      case "pause":
        ok = cur.pause();
        break;
      case "resume":
        ok = cur.resume();
        break;
      case "skip":
        ok = cur.skip();
        break;
      case "stop":
        cur.stop();
        ok = true;
        break;
      default:
        throw new Error(`未知操作：${String(action)}`);
    }
    if (!ok) throw new Error(`现在无法执行「${action}」`);
    return { action };
  }

  statusPayload(): DaemonStatusPayload {
    this.reloadConfigIfChanged();
    const llm = effectiveLlm(this.config);
    return {
      current: this.current ? this.current.snapshotCopy() : null,
      recent: this.recentSummaries(),
      config: {
        ttsProvider: this.config.tts.provider,
        llmEnabled: llm.enabled,
        llmModel: llm.model,
        llmProvider: llm.provider,
        llmBaseUrl: llm.baseUrl,
        orcaWatcher: Boolean(this.orcaWatcher),
        clipboardWatch: Boolean(this.clipboardWatcher),
      },
    };
  }

  // ---------------------------------------------------------------- HTTP

  private isAuthorized(req: Request, url: URL): boolean {
    const header = req.headers.get("x-earful-token");
    if (header && header === this.token) return true;
    const query = url.searchParams.get("token");
    return Boolean(query && query === this.token);
  }

  private handleEvents(req: Request): Response {
    let client: ReadableStreamDefaultController<Uint8Array> | null = null;
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        client = controller;
        this.sseClients.add(controller);
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(this.snapshotEvent())}\n\n`));
        } catch {
          // client went away immediately
        }
        req.signal.addEventListener(
          "abort",
          () => {
            if (client) this.sseClients.delete(client);
            try {
              controller.close();
            } catch {
              // already closed
            }
          },
          { once: true },
        );
      },
      cancel: () => {
        if (client) this.sseClients.delete(client);
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  }

  private async handleRequest(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    if (req.method === "GET" && (path === "/" || path === "/index.html")) {
      return new Response(HUD_HTML, {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    if (req.method === "GET" && (path === "/setup" || path === "/setup/")) {
      return new Response(SETUP_HTML, {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    if (path === "/favicon.ico") return new Response(null, { status: 204 });
    if (req.method === "GET" && path === "/health") {
      return jsonResponse({ ok: true, name: NAME, version: VERSION, pid: process.pid, uptimeMs: Date.now() - this.startedAt });
    }
    if (!path.startsWith("/api/")) return jsonResponse({ ok: false, error: "not found" }, 404);
    if (!this.isAuthorized(req, url)) return jsonResponse({ ok: false, error: "unauthorized" }, 401);

    if (req.method === "GET" && path === "/api/status") {
      return jsonResponse({ ok: true, ...this.statusPayload() });
    }
    if (req.method === "GET" && path === "/api/history") {
      return jsonResponse({ ok: true, history: this.history });
    }
    if (req.method === "GET" && path === "/api/events") {
      return this.handleEvents(req);
    }
    if (req.method === "POST" && path === "/api/reload") {
      const reloaded = this.reloadConfigIfChanged();
      return jsonResponse({ ok: true, reloaded });
    }
    if (req.method === "GET" && path === "/api/setup/status") {
      return jsonResponse({ ok: true, status: this.setupStatus() });
    }
    if (req.method === "POST" && path === "/api/setup/config") {
      let body: SetupConfigPatch;
      try {
        body = (await req.json()) as SetupConfigPatch;
      } catch {
        return jsonResponse({ ok: false, error: "无效的 JSON" }, 400);
      }
      const res = this.applySetupConfig(body);
      return jsonResponse({ ok: res.ok, errors: res.errors, error: res.errors[0], status: res.status }, res.ok ? 200 : 400);
    }
    if (req.method === "POST" && path === "/api/setup/agent") {
      let body: { agent?: string; enabled?: boolean };
      try {
        body = (await req.json()) as { agent?: string; enabled?: boolean };
      } catch {
        return jsonResponse({ ok: false, error: "无效的 JSON" }, 400);
      }
      const res = this.setupSetAgent(String(body.agent ?? ""), Boolean(body.enabled));
      return jsonResponse({ ok: res.ok, message: res.message, error: res.ok ? undefined : res.message, status: res.status });
    }
    if (req.method === "POST" && path === "/api/setup/llm-test") {
      const res = await this.setupLlmTest();
      return jsonResponse({ ok: res.ok, message: res.message, error: res.ok ? undefined : res.message });
    }
    if (req.method === "POST" && path === "/api/setup/tts-preview") {
      const res = await this.setupTtsPreview();
      if (!res.ok) return jsonResponse({ ok: false, error: res.error }, 400);
      return new Response(new Uint8Array(res.audio), {
        headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
      });
    }
    if (req.method === "POST" && path === "/api/setup/test") {
      let body: { text?: string } = {};
      try {
        body = (await req.json()) as { text?: string };
      } catch {
        // empty body is fine
      }
      try {
        const result = this.setupTestSpeak(body.text);
        return jsonResponse({ ok: true, sessionId: result.sessionId, message: "已开始讲解" });
      } catch (err) {
        return jsonResponse({ ok: false, error: errorMessage(err) }, 400);
      }
    }
    if (req.method === "POST" && path === "/api/setup/autostart") {
      let body: { enabled?: boolean };
      try {
        body = (await req.json()) as { enabled?: boolean };
      } catch {
        return jsonResponse({ ok: false, error: "无效的 JSON" }, 400);
      }
      const res = this.setupSetAutostart(Boolean(body.enabled));
      return jsonResponse({ ok: res.ok, message: res.message, error: res.ok ? undefined : res.message, status: res.status });
    }
    if (req.method === "POST" && path === "/api/setup/tray") {
      let body: { action?: string };
      try {
        body = (await req.json()) as { action?: string };
      } catch {
        return jsonResponse({ ok: false, error: "无效的 JSON" }, 400);
      }
      const res = await this.setupTray(String(body.action ?? "start"));
      return jsonResponse({ ok: res.ok, message: res.message, error: res.ok ? undefined : res.message, status: res.status });
    }
    if (req.method === "POST" && path === "/api/utterance") {
      let body: { utterance?: Utterance } & Partial<Utterance>;
      try {
        body = (await req.json()) as { utterance?: Utterance } & Partial<Utterance>;
      } catch {
        return jsonResponse({ ok: false, error: "无效的 JSON" }, 400);
      }
      const utterance = (body?.utterance ?? body) as Utterance;
      try {
        const result = this.enqueue(utterance);
        return jsonResponse({ ok: true, ...result });
      } catch (err) {
        return jsonResponse({ ok: false, error: errorMessage(err) }, 400);
      }
    }
    if (req.method === "POST" && path === "/api/control") {
      let body: { action?: string };
      try {
        body = (await req.json()) as { action?: string };
      } catch {
        return jsonResponse({ ok: false, error: "无效的 JSON" }, 400);
      }
      try {
        const result = this.control(body?.action as ControlAction);
        return jsonResponse({ ok: true, ...result });
      } catch (err) {
        return jsonResponse({ ok: false, error: errorMessage(err) }, 400);
      }
    }
    return jsonResponse({ ok: false, error: "not found" }, 404);
  }
}

/** Entry point for `earful daemon`: runs the daemon in the foreground. */
export async function runDaemon(portOverride?: number): Promise<void> {
  const config = loadConfig();
  const port = portOverride ?? config.daemon.port;
  const daemon = new EarfulDaemon({ config });
  try {
    await daemon.start(port);
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === "EADDRINUSE") {
      const existing = await healthCheck(port);
      if (existing?.name === NAME) {
        logLine(`daemon already running on port ${port}`);
        return;
      }
      console.error(`端口 ${port} 已被其他程序占用。可用 EARFUL_PORT 或 earful config set daemon.port <端口> 修改。`);
      process.exit(1);
    }
    console.error(`守护进程启动失败：${errorMessage(err)}`);
    process.exit(1);
  }
  const shutdown = () => {
    daemon.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
