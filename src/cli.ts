import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { claudeHookToUtterance } from "./adapters/claude-code.ts";
import { parseCodexNotify } from "./adapters/codex.ts";
import { disableAutostart, enableAutostart, getAutostartStatus } from "./autostart.ts";
import {
  ApiError,
  ensureDaemon,
  getStatus,
  healthCheck,
  hudUrl,
  notifyDaemonReload,
  sendControl,
  sendUtterance,
  type StatusResponse,
} from "./client.ts";
import { readClipboard } from "./core/clipboard.ts";
import {
  configPath,
  defaultClaudeSettingsPath,
  defaultCodexConfigPath,
  earfulHome,
  effectiveLlm,
  ensureToken,
  loadConfig,
  maskSecret,
  pidPath,
  saveConfig,
  TTS_PROVIDERS,
  type EarfulConfig,
  type TtsProvider,
} from "./core/config.ts";
import { errorMessage, logLine } from "./core/log.ts";
import { SystemSpeaker } from "./core/player.ts";
import { findBinary } from "./core/proc.ts";
import type { ControlAction } from "./core/types.ts";
import { runDaemon } from "./daemon.ts";
import { isClaudeHookInstalled } from "./integrations/claude-hooks.ts";
import { isOurCodexCommand, readCodexNotify } from "./integrations/codex-notify.ts";
import { loadHooksState } from "./integrations/hooks-state.ts";
import { resolveOrcaBin } from "./integrations/orca-watch.ts";
import { runSetup, type SetupOptions } from "./setup.ts";
import { isTrayRunning, startTray, stopTray } from "./tray/index.ts";
import { describeVoice, previewVoice, resolveVoiceArg, VOICE_PRESETS } from "./voices.ts";
import { NAME, VERSION } from "./version.ts";

const HELP = `${NAME} ${VERSION} — 把任何 AI 的长回答，讲成老师上课

用法：
  earful [选项] [文本...]          讲解文本；无文本时读管道输入，否则读剪贴板
  earful -f answer.md -q "问题"    讲解文件内容，并带上原始问题
  earful last                      再听一遍上一段讲解

播放控制：
  earful status                    查看当前状态与最近讲解
  earful pause | resume | skip | stop | replay | toggle-pause
  earful hud [--no-open]           打开同步字幕与控制面板

音色：
  earful voices                    列出精选音色（当前音色标 ★）
  earful voices try [音色|序号] [文本]  试听某个音色（不修改配置）
  earful voices try-all            依次试听全部精选音色
  earful voices use <音色|序号>    设为默认音色（即时生效）

桌面集成：
  earful tray                      启动菜单栏（macOS）/ 托盘（Windows）助手 + 全局热键
  earful tray stop                 退出菜单栏 / 托盘助手
  earful autostart on|off|status   登录后自动启动（macOS LaunchAgent / Windows 注册表 / Linux systemd 用户服务）
  （Linux：用 earful config set clipboard.watch true + 系统快捷键绑定 earful --force --source clipboard）

接入 agent：
  earful setup                     打开网页设置向导（推荐：点按钮配置 agent / 模型 / 语音 / 自启）
  earful setup --cli               终端交互式配置（旧版）
  earful setup --no-open           只打印网页设置地址，不自动打开浏览器
  earful setup --yes               无交互，按检测结果自动接入（脚本 / 自动化）
  earful setup --agents claude-code,codex,orca --llm-key <key>
  earful uninstall-hooks           移除 Claude Code / Codex 的 hook 配置
  earful hook claude-code|codex    供 agent hook 调用（读取 stdin 或 argv 里的 JSON）

其他：
  earful config [show|path|get <key>|set <key> <value>]
  earful doctor                    检查环境、配置与适配器
  earful daemon [--port N]         前台运行守护进程
  earful daemon stop               停止后台守护进程（下次讲解会自动重启）
  earful version | help

选项：
  -f, --file <path>      从文件读取回答
  -q, --question <text>  原始问题
  --source <name>        来源标签（默认 cli）
  --force                忽略去重，强制重新讲解
  --no-cache             不读写脚本缓存
  -h, --help             显示帮助
`;

interface SpeakArgs {
  textParts: string[];
  file?: string;
  question?: string;
  source: string;
  force: boolean;
  noCache: boolean;
  help: boolean;
}

function parseSpeakArgs(args: string[]): SpeakArgs {
  const out: SpeakArgs = { textParts: [], source: "cli", force: false, noCache: false, help: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--") {
      out.textParts.push(...args.slice(i + 1));
      break;
    }
    if (a === "-f" || a === "--file") {
      const v = args[++i];
      if (!v) throw new Error("--file 需要一个路径");
      out.file = v;
      continue;
    }
    if (a === "-q" || a === "--question") {
      const v = args[++i];
      if (v === undefined) throw new Error("--question 需要一个值");
      out.question = v;
      continue;
    }
    if (a === "--source") {
      out.source = args[++i] ?? "cli";
      continue;
    }
    if (a === "--force") {
      out.force = true;
      continue;
    }
    if (a === "--no-cache") {
      out.noCache = true;
      continue;
    }
    if (a === "-h" || a === "--help") {
      out.help = true;
      continue;
    }
    if (a.startsWith("-") && a.length > 1) throw new Error(`未知选项：${a}`);
    out.textParts.push(a);
  }
  return out;
}

async function readStdinText(): Promise<string> {
  if (process.stdin.isTTY) return "";
  try {
    return await Bun.stdin.text();
  } catch {
    return "";
  }
}

async function cmdSpeak(args: string[]): Promise<void> {
  const parsed = parseSpeakArgs(args);
  if (parsed.help) {
    console.log(HELP);
    return;
  }

  let answer = "";
  if (parsed.file) {
    try {
      answer = readFileSync(parsed.file, "utf8");
    } catch (err) {
      throw new Error(`读取文件失败（${parsed.file}）：${errorMessage(err)}`);
    }
  } else if (parsed.textParts.length > 0) {
    answer = parsed.textParts.join(" ");
  } else {
    const piped = await readStdinText();
    if (piped.trim()) {
      answer = piped;
    } else {
      const clip = readClipboard();
      if (clip && clip.trim()) answer = clip;
    }
  }

  if (!answer.trim()) {
    throw new Error("没有拿到要讲解的内容：请传入文本、用管道输入，或先复制 AI 的回答。");
  }

  const config = loadConfig();
  const result = await sendUtterance(config, {
    answer,
    question: parsed.question,
    source: parsed.source,
    force: parsed.force,
    noCache: parsed.noCache,
  });

  if (result.deduped) {
    console.log("这段内容刚刚讲过，已跳过重复播放（加 --force 可强制重讲）。");
    return;
  }
  const hint = "（字幕与控制：earful hud · 停止：earful stop）";
  if (result.cached) console.log(`🔊 命中上次的讲解缓存，马上重播。${hint}`);
  else console.log(`🔊 已交给 Earful，正在把回答讲给你听…${hint}`);
}

function forwardCodexNotify(rawPayload: string): void {
  const state = loadHooksState();
  const prev = state.codex?.previousNotify;
  if (!prev || prev.length === 0) return;
  try {
    const child = spawn(prev[0]!, [...prev.slice(1), rawPayload], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.on("error", () => {});
    child.unref();
  } catch (err) {
    logLine(`forward codex notify failed: ${errorMessage(err)}`);
  }
}

async function cmdHook(args: string[]): Promise<void> {
  const name = args[0];
  try {
    if (name === "claude-code") {
      const raw = await readStdinText();
      if (!raw.trim()) return;
      const utterance = claudeHookToUtterance(raw);
      if (!utterance) return;
      const config = loadConfig();
      await sendUtterance(config, utterance);
    } else if (name === "codex") {
      const argPayload = args[1];
      const raw = argPayload && argPayload.trim().startsWith("{") ? argPayload : await readStdinText();
      if (!raw.trim()) return;
      forwardCodexNotify(raw);
      const utterance = parseCodexNotify(raw);
      if (!utterance) return;
      const config = loadConfig();
      await sendUtterance(config, utterance);
    } else {
      console.error(`未知 hook：${name ?? "(空)"}。支持：claude-code、codex`);
    }
  } catch (err) {
    // Hooks must never break the calling agent: log and exit 0.
    logLine(`hook ${name ?? "?"} failed: ${errorMessage(err)}`);
  }
}

async function cmdControl(action: ControlAction, config: EarfulConfig): Promise<void> {
  if (!(await healthCheck(config.daemon.port))) {
    console.log("Earful 守护进程没有在运行，当前没有正在讲解的内容。");
    return;
  }
  try {
    const res = (await sendControl(config, action)) as { ok: boolean; result?: { cached?: boolean } };
    switch (action) {
      case "pause":
        console.log("⏸ 已暂停。");
        break;
      case "resume":
        console.log("▶ 继续讲解。");
        break;
      case "skip":
        console.log("⏭ 跳到下一句。");
        break;
      case "stop":
        console.log("⏹ 已停止。");
        break;
      case "replay":
        console.log(res.result?.cached ? "🔊 正在重播上次的讲解（命中缓存）。" : "🔊 正在重新讲解上次的回答…");
        break;
    }
  } catch (err) {
    if (err instanceof ApiError && err.status !== 0) {
      console.log(err.message);
      return;
    }
    throw err;
  }
}

function cmdAutostart(args: string[]): void {
  const sub = (args[0] || "status").toLowerCase();
  if (sub === "on" || sub === "enable") {
    const res = enableAutostart();
    console.log(res.message);
    if (!res.ok) process.exitCode = 1;
    return;
  }
  if (sub === "off" || sub === "disable") {
    const res = disableAutostart();
    console.log(res.message);
    if (!res.ok) process.exitCode = 1;
    return;
  }
  if (sub === "status") {
    const st = getAutostartStatus();
    console.log(`登录自启：${st.enabled ? "已开启" : "未开启"}（${st.path}）`);
    console.log(`  ${st.detail}`);
    return;
  }
  throw new Error(`未知子命令：${sub}（可用：on / off / status）`);
}

async function cmdVoices(config: EarfulConfig, args: string[]): Promise<void> {
  const sub = args[0] || "list";
  if (sub === "list" || sub === "ls") {
    const current = config.tts.voice;
    console.log(`当前音色：${describeVoice(current)}（${current}） · 语速 ${config.tts.rate} · 音调 ${config.tts.pitch}`);
    console.log("");
    VOICE_PRESETS.forEach((p, i) => {
      const mark = p.name === current ? "★" : " ";
      console.log(`${mark} ${String(i + 1).padStart(2)}. ${p.label.padEnd(4)} ${p.name.padEnd(34)} ${p.desc}`);
    });
    if (!VOICE_PRESETS.some((p) => p.name === current)) {
      console.log(`\n当前音色 ${current} 不在精选列表中（自定义 Edge voice）。`);
    }
    console.log("\n试听某个音色：earful voices try <序号|名称>");
    console.log("依次试听全部：earful voices try-all");
    console.log("切换默认音色：earful voices use <序号|名称>");
    console.log("调整语速/音调：earful config set tts.rate -8%   /   earful config set tts.pitch -2Hz");
    console.log("说明：以上是 Edge / Azure 音色；OpenAI TTS 使用 alloy、coral、nova、sage、shimmer 等音色名。");
    return;
  }
  if (sub === "use") {
    const input = args[1];
    if (!input) throw new Error("用法：earful voices use <序号|音色名>");
    const voice = resolveVoiceArg(input);
    if (!voice) throw new Error(`无法识别音色：${input}。运行 earful voices 查看可选音色。`);
    config.tts.voice = voice;
    saveConfig(config);
    const reloaded = await notifyDaemonReload(config);
    console.log(`已切换音色：${describeVoice(voice)}（${voice}）${reloaded ? "，已即时生效" : "，下次讲解生效"}。`);
    console.log("试听一下：earful voices try");
    return;
  }
  if (sub === "try") {
    let voice = config.tts.voice;
    let restStart = 1;
    const first = args[1];
    if (first !== undefined) {
      const parsed = resolveVoiceArg(first);
      if (parsed) {
        voice = parsed;
        restStart = 2;
      }
    }
    const sample = args.slice(restStart).join(" ").trim() || undefined;
    console.log(`▶ 试听：${describeVoice(voice)} · 语速 ${config.tts.rate} · 音调 ${config.tts.pitch}`);
    const res = await previewVoice(config, voice, sample);
    console.log(res.message);
    if (!res.ok) process.exitCode = 1;
    return;
  }
  if (sub === "try-all") {
    for (const p of VOICE_PRESETS) {
      console.log(`\n▶ ${p.label} · ${p.desc}（${p.name}）`);
      const res = await previewVoice(config, p.name);
      if (!res.ok) console.log(res.message);
    }
    console.log("\n试听完成。用 earful voices use <序号|名称> 切换默认音色。");
    return;
  }
  throw new Error(`未知子命令：${sub}（可用：list / try / try-all / use）`);
}

async function cmdTogglePause(config: EarfulConfig): Promise<void> {
  if (!(await healthCheck(config.daemon.port))) {
    console.log("Earful 守护进程没有在运行，当前没有正在讲解的内容。");
    return;
  }
  const status = await getStatus(config);
  const cur = status.current;
  if (!cur || cur.status === "done" || cur.status === "error" || cur.status === "cancelled") {
    console.log("当前没有正在讲解的内容。");
    return;
  }
  const action = cur.status === "paused" ? "resume" : "pause";
  try {
    await sendControl(config, action);
    console.log(action === "resume" ? "▶ 继续讲解。" : "⏸ 已暂停。");
  } catch (err) {
    if (err instanceof ApiError) console.log(err.message);
    else throw err;
  }
}

async function cmdTray(config: EarfulConfig, args: string[]): Promise<void> {
  if (args[0] === "stop") {
    const stopped = stopTray();
    console.log(stopped ? "已退出菜单栏/托盘助手。" : "菜单栏/托盘助手没有在运行。");
    return;
  }
  if (args[0] === "status") {
    const pid = isTrayRunning();
    console.log(pid !== null ? `菜单栏/托盘助手运行中（pid ${pid}）。` : "菜单栏/托盘助手未运行。");
    return;
  }
  await ensureDaemon(config);
  const res = await startTray();
  console.log(res.message);
  if (!res.ok) process.exitCode = 1;
}

function formatClock(ts?: number): string {
  if (!ts) return "--:--";
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function printStatus(status: StatusResponse, config: EarfulConfig): void {
  const cur = status.current;
  if (!cur) {
    console.log("当前状态：空闲（还没有讲解记录）");
  } else {
    console.log(`当前状态：${cur.status} · 来源 ${cur.source}${cur.question ? ` · 问题：${cur.question.slice(0, 60)}` : ""}`);
    const done = cur.chunks.filter((c) => c.state === "done" || c.state === "skipped").length;
    console.log(`进度：${done}/${cur.chunks.length} 句 · 语音 ${cur.tts} · 讲解稿 ${cur.llm}`);
    if (cur.script) {
      const preview = cur.script.length > 160 ? cur.script.slice(0, 160) + "…" : cur.script;
      console.log(`讲解稿：${preview}`);
    }
    if (cur.error) console.log(`错误：${cur.error}`);
  }
  console.log(
    `配置：TTS ${status.config.ttsProvider} · 大模型 ${status.config.llmEnabled ? `${status.config.llmProvider}/${status.config.llmModel}` : "未配置（直接朗读要点）"} · Orca 监听 ${status.config.orcaWatcher ? "开" : "关"} · 剪贴板监听 ${status.config.clipboardWatch ? "开" : "关"}`,
  );
  if (status.recent.length > 0) {
    console.log("\n最近讲解：");
    for (const item of status.recent.slice(-8).reverse()) {
      const text = item.question || item.script || "（无标题）";
      console.log(`  ${formatClock(item.startedAt)}  [${item.source}]  ${text.replace(/\s+/g, " ").slice(0, 70)}`);
    }
  }
}

async function cmdStatus(config: EarfulConfig): Promise<void> {
  if (!(await healthCheck(config.daemon.port))) {
    console.log("Earful 守护进程没有在运行（下次讲解或 hook 触发时会自动启动）。");
    return;
  }
  const status = await getStatus(config);
  printStatus(status, config);
}

function openInBrowser(url: string): void {
  try {
    let cmd: string;
    let args: string[];
    if (process.platform === "darwin") {
      cmd = "open";
      args = [url];
    } else if (process.platform === "win32") {
      cmd = "cmd";
      args = ["/c", "start", "", url];
    } else {
      cmd = "xdg-open";
      args = [url];
    }
    const child = spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: true });
    child.on("error", () => {});
    child.unref();
  } catch {
    // ignore
  }
}

async function cmdHud(config: EarfulConfig, args: string[]): Promise<void> {
  await ensureDaemon(config);
  const token = ensureToken();
  const url = hudUrl(config, token);
  console.log(`字幕与控制面板：${url}`);
  if (!args.includes("--no-open")) openInBrowser(url);
}

const CONFIG_SCHEMA: Record<string, { type: "string" | "number" | "boolean" | "enum"; enumValues?: string[] }> = {
  "llm.baseUrl": { type: "string" },
  "llm.apiKey": { type: "string" },
  "llm.model": { type: "string" },
  "llm.enabled": { type: "boolean" },
  "tts.provider": { type: "enum", enumValues: [...TTS_PROVIDERS] },
  "tts.voice": { type: "string" },
  "tts.rate": { type: "string" },
  "tts.pitch": { type: "string" },
  "tts.apiKey": { type: "string" },
  "tts.baseUrl": { type: "string" },
  "tts.model": { type: "string" },
  "tts.region": { type: "string" },
  "script.durationSec": { type: "number" },
  "script.maxAnswerChars": { type: "number" },
  "daemon.port": { type: "number" },
  "playback.interrupt": { type: "boolean" },
  "playback.dedupeWindowSec": { type: "number" },
  "adapters.claudeCode": { type: "boolean" },
  "adapters.codex": { type: "boolean" },
  "adapters.orca": { type: "boolean" },
  "adapters.orcaPollMs": { type: "number" },
  "clipboard.watch": { type: "boolean" },
  "clipboard.minChars": { type: "number" },
  "clipboard.pollMs": { type: "number" },
  "cache.enabled": { type: "boolean" },
  "cache.scriptTtlDays": { type: "number" },
};

function parseConfigValue(key: string, raw: string): string | number | boolean {
  const schema = CONFIG_SCHEMA[key];
  if (!schema) {
    throw new Error(`未知配置项：${key}\n可用配置项：\n  ${Object.keys(CONFIG_SCHEMA).join("\n  ")}`);
  }
  if (schema.type === "boolean") {
    const v = raw.toLowerCase();
    if (["true", "1", "yes", "on"].includes(v)) return true;
    if (["false", "0", "no", "off"].includes(v)) return false;
    throw new Error(`${key} 需要 true 或 false`);
  }
  if (schema.type === "number") {
    const n = Number(raw);
    if (!Number.isFinite(n)) throw new Error(`${key} 需要数字`);
    return n;
  }
  if (schema.type === "enum") {
    if (!schema.enumValues!.includes(raw)) throw new Error(`${key} 只能是：${schema.enumValues!.join(" / ")}`);
    return raw;
  }
  if (key === "tts.rate" && !/^[+-]\d+%$/.test(raw)) {
    throw new Error("tts.rate 格式应类似 +0% 或 -10%");
  }
  if (key === "tts.pitch" && !/^[+-]\d+(Hz|st|%)$/.test(raw)) {
    throw new Error("tts.pitch 格式应类似 +0Hz、-2Hz 或 -10%");
  }
  return raw;
}

function setDeep(obj: Record<string, unknown>, key: string, value: unknown): void {
  const parts = key.split(".");
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i]!;
    if (!cur[p] || typeof cur[p] !== "object") cur[p] = {};
    cur = cur[p] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]!] = value;
}

function getDeep(obj: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((acc, part) => {
    if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[part];
    return undefined;
  }, obj);
}

function maskedConfig(config: EarfulConfig): EarfulConfig {
  const copy = JSON.parse(JSON.stringify(config)) as EarfulConfig;
  if (copy.llm.apiKey) copy.llm.apiKey = maskSecret(copy.llm.apiKey);
  if (copy.tts.apiKey) copy.tts.apiKey = maskSecret(copy.tts.apiKey);
  return copy;
}

async function cmdConfig(args: string[], config: EarfulConfig): Promise<void> {
  const sub = args[0] || "show";
  if (sub === "path") {
    console.log(configPath());
    return;
  }
  if (sub === "show") {
    console.log(JSON.stringify(maskedConfig(config), null, 2));
    return;
  }
  if (sub === "get") {
    const key = args[1];
    if (!key) throw new Error("用法：earful config get <key>");
    if (!CONFIG_SCHEMA[key]) throw new Error(`未知配置项：${key}`);
    const value = getDeep(config, key);
    if ((key === "llm.apiKey" || key === "tts.apiKey") && typeof value === "string") console.log(value ? maskSecret(value) : "");
    else if (typeof value === "object") console.log(JSON.stringify(value));
    else console.log(String(value ?? ""));
    return;
  }
  if (sub === "set") {
    const key = args[1];
    const rawValue = args.slice(2).join(" ");
    if (!key || rawValue === "") throw new Error("用法：earful config set <key> <value>");
    const value = parseConfigValue(key, rawValue);
    setDeep(config as unknown as Record<string, unknown>, key, value);
    saveConfig(config);
    const shown = (key === "llm.apiKey" || key === "tts.apiKey") && typeof value === "string" ? maskSecret(value) : String(value);
    console.log(`已保存：${key} = ${shown}`);
    const reloaded = await notifyDaemonReload(config);
    if (key === "daemon.port") {
      console.log("（端口修改需要重启守护进程：earful daemon stop，下次讲解会自动按新端口启动）");
    } else if (reloaded) {
      console.log("（守护进程正在运行，新配置已即时生效）");
    } else {
      console.log("（新配置会在下一次讲解时自动生效）");
    }
    return;
  }
  throw new Error(`未知子命令：${sub}（可用：show / path / get / set）`);
}

function firstClipboardBinary(): string | null {
  if (process.platform === "darwin") return findBinary("pbpaste");
  if (process.platform === "win32") return findBinary("powershell") || findBinary("powershell.exe");
  for (const b of ["wl-paste", "xclip", "xsel"]) {
    const found = findBinary(b);
    if (found) return found;
  }
  return null;
}

async function cmdDoctor(config: EarfulConfig): Promise<void> {
  console.log(`${NAME} ${VERSION}`);
  console.log(`状态目录：${earfulHome()}`);
  console.log(`配置文件：${configPath()}`);
  console.log(`设置向导：运行 earful setup 打开网页设置（或点菜单栏图标 → 打开设置…）`);

  const health = await healthCheck(config.daemon.port);
  console.log(
    health
      ? `守护进程：运行中（端口 ${config.daemon.port}，pid ${health.pid}，v${health.version}）`
      : `守护进程：未运行（首次讲解时会自动在端口 ${config.daemon.port} 启动）`,
  );

  const llm = effectiveLlm(config);
  console.log(
    llm.enabled
      ? `大模型：${llm.provider} · ${llm.model} · ${llm.baseUrl} · Key ${maskSecret(llm.apiKey)}`
      : "大模型：未配置（会直接朗读回答要点；运行 earful setup 配置后可获得老师式讲解）",
  );

  const llmFromConfig = Boolean(config.llm.apiKey);
  if (llm.enabled && !llmFromConfig) {
    console.log(`  ↳ Key 来自环境变量，若要持久保存可运行：earful config set llm.apiKey <key>`);
  }

  const speakerInfo = new SystemSpeaker().info();
  console.log(
    `语音：provider=${config.tts.provider} · voice=${config.tts.voice} · rate=${config.tts.rate} · pitch=${config.tts.pitch}`,
  );
  if (config.tts.provider === "openai") {
    const key = config.tts.apiKey || process.env.EARFUL_TTS_API_KEY || process.env.OPENAI_API_KEY || "";
    console.log(
      `  ↳ OpenAI 兼容 TTS：model=${config.tts.model} · baseUrl=${config.tts.baseUrl} · Key ${key ? maskSecret(key) : "未配置"}`,
    );
  } else if (config.tts.provider === "azure") {
    const key = config.tts.apiKey || process.env.EARFUL_TTS_API_KEY || process.env.AZURE_SPEECH_KEY || "";
    console.log(`  ↳ Azure 语音：region=${config.tts.region || "未配置"} · Key ${key ? maskSecret(key) : "未配置"}`);
  } else if (config.tts.provider === "system") {
    console.log("  ↳ 使用本机系统语音（离线）");
  } else {
    console.log("  ↳ 在线 Edge TTS：已内置（需要联网，失败自动退回系统语音）");
  }
  console.log(`  ↳ 音频播放器：${speakerInfo.audioBackend ?? "未找到（云端/Edge 音频将无法播放，会退回系统语音）"}`);
  console.log(`  ↳ 系统语音兜底：${speakerInfo.systemTts ?? "未找到"}`);

  const clip = firstClipboardBinary();
  console.log(`剪贴板读取：${clip ?? "未找到（无参数的 earful 可能无法读取剪贴板）"}`);
  const trayPid = isTrayRunning();
  console.log(
    `剪贴板监听：${config.clipboard.watch ? "已开启" : "未开启"}（长度 ≥ ${config.clipboard.minChars} 字，每 ${config.clipboard.pollMs}ms 检查${process.platform === "win32" ? "，由托盘助手负责" : ""}）` +
      ` · 菜单栏/托盘助手 ${trayPid !== null ? `运行中（pid ${trayPid}）` : "未运行"}`,
  );

  const claudePath = defaultClaudeSettingsPath();
  const claudeHook = isClaudeHookInstalled(claudePath);
  console.log(
    `Claude Code：${existsSync(claudePath) ? claudePath : "未发现 ~/.claude/settings.json"} · Stop hook ${claudeHook ? "已安装 ✓" : "未安装"}`,
  );

  const codexPath = defaultCodexConfigPath();
  let codexInstalled = false;
  if (existsSync(codexPath)) {
    try {
      const notify = readCodexNotify(readFileSync(codexPath, "utf8"));
      codexInstalled = isOurCodexCommand(notify);
    } catch {
      codexInstalled = false;
    }
  }
  console.log(
    `Codex：${existsSync(codexPath) ? codexPath : "未发现 ~/.codex/config.toml"} · notify ${codexInstalled ? "已安装 ✓" : "未安装"}`,
  );

  const orcaBin = resolveOrcaBin();
  console.log(
    `Orca：${orcaBin ?? "未找到 orca CLI"} · 自动监听 ${config.adapters.orca ? "已开启" : "已关闭"}（每 ${config.adapters.orcaPollMs}ms 检查一次）`,
  );

  if (health) {
    try {
      const status = await getStatus(config);
      console.log(`当前 daemon：Orca 监听 ${status.config.orcaWatcher ? "运行中" : "未运行"}`);
    } catch {
      // ignore
    }
  }
}

function parseSetupArgs(args: string[]): SetupOptions {
  const opts: SetupOptions = { agents: null };
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    switch (a) {
      case "-y":
      case "--yes":
        opts.yes = true;
        break;
      case "--dry-run":
        opts.dryRun = true;
        break;
      case "--no-hooks":
        opts.noHooks = true;
        break;
      case "--uninstall":
        opts.uninstall = true;
        break;
      case "--agents": {
        const v = args[++i];
        if (!v) throw new Error("--agents 需要一个值，例如 claude-code,codex,orca");
        opts.agents = v
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        break;
      }
      case "--llm-key": {
        const v = args[++i];
        if (v === undefined) throw new Error("--llm-key 需要一个值");
        opts.llmKey = v;
        break;
      }
      case "--llm-base-url": {
        const v = args[++i];
        if (v === undefined) throw new Error("--llm-base-url 需要一个值");
        opts.llmBaseUrl = v;
        break;
      }
      case "--llm-model": {
        const v = args[++i];
        if (v === undefined) throw new Error("--llm-model 需要一个值");
        opts.llmModel = v;
        break;
      }
      case "--tts": {
        const v = args[++i];
        if (!v || !(TTS_PROVIDERS as readonly string[]).includes(v)) {
          throw new Error(`--tts 只能是 ${TTS_PROVIDERS.join(" / ")}`);
        }
        opts.tts = v as TtsProvider;
        break;
      }
      case "--voice": {
        const v = args[++i];
        if (v === undefined) throw new Error("--voice 需要一个值");
        opts.voice = v;
        break;
      }
      default:
        throw new Error(`未知选项：${a}`);
    }
  }
  return opts;
}

async function cmdSetup(args: string[]): Promise<void> {
  const cliFlag = args.includes("--cli");
  const noOpen = args.includes("--no-open");
  const legacy = args.filter((a) => a !== "--cli" && a !== "--no-open");
  if (cliFlag || legacy.length > 0) {
    await runSetup(parseSetupArgs(legacy));
    return;
  }
  const config = loadConfig();
  await ensureDaemon(config);
  const token = ensureToken();
  const url = `http://127.0.0.1:${config.daemon.port}/setup?token=${encodeURIComponent(token)}`;
  console.log(`Earful 设置页面：${url}`);
  if (noOpen) console.log("（已跳过自动打开浏览器，请手动在浏览器打开上面的地址）");
  else openInBrowser(url);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const cmd = argv[0];

  try {
    switch (cmd) {
      case undefined:
        await cmdSpeak([]);
        break;
      case "help":
      case "-h":
      case "--help":
        console.log(HELP);
        break;
      case "version":
      case "-v":
      case "--version":
        console.log(`${NAME} ${VERSION}`);
        break;
      case "say":
        await cmdSpeak(argv.slice(1));
        break;
      case "pause":
      case "resume":
      case "skip":
      case "stop":
      case "replay":
        await cmdControl(cmd, loadConfig());
        break;
      case "last":
        await cmdControl("replay", loadConfig());
        break;
      case "toggle-pause":
        await cmdTogglePause(loadConfig());
        break;
      case "tray":
        await cmdTray(loadConfig(), argv.slice(1));
        break;
      case "voices":
      case "voice":
        await cmdVoices(loadConfig(), argv.slice(1));
        break;
      case "autostart":
        cmdAutostart(argv.slice(1));
        break;
      case "status":
        await cmdStatus(loadConfig());
        break;
      case "hud":
        await cmdHud(loadConfig(), argv.slice(1));
        break;
      case "hook":
        await cmdHook(argv.slice(1));
        process.exit(0);
        break;
      case "setup":
        await cmdSetup(argv.slice(1));
        break;
      case "uninstall-hooks":
        await runSetup({ uninstall: true, yes: true });
        break;
      case "config":
        await cmdConfig(argv.slice(1), loadConfig());
        break;
      case "doctor":
        await cmdDoctor(loadConfig());
        break;
      case "daemon": {
        if (argv[1] === "stop") {
          try {
            const pid = Number(readFileSync(pidPath(), "utf8").trim());
            if (pid > 0) process.kill(pid, "SIGTERM");
            console.log("已停止 Earful 守护进程（下次讲解时会自动重启）。");
          } catch {
            console.log("Earful 守护进程没有在运行。");
          }
          break;
        }
        let port: number | undefined;
        const idx = argv.indexOf("--port");
        if (idx >= 0) {
          const v = argv[idx + 1];
          if (!v || !/^\d+$/.test(v)) throw new Error("--port 需要一个数字端口");
          port = Number(v);
        }
        await runDaemon(port);
        break;
      }
      default:
        await cmdSpeak(argv);
        break;
    }
  } catch (err) {
    console.error(`✗ ${errorMessage(err)}`);
    process.exit(1);
  }
}

await main();
