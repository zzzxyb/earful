import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline/promises";
import { hookCommandArray, hookCommandLine, notifyDaemonReload } from "./client.ts";
import {
  configPath,
  defaultClaudeSettingsPath,
  defaultCodexConfigPath,
  effectiveLlm,
  loadConfig,
  maskSecret,
  saveConfig,
  TTS_PROVIDERS,
  type EarfulConfig,
  type TtsProvider,
} from "./core/config.ts";
import { errorMessage } from "./core/log.ts";
import { findBinary } from "./core/proc.ts";
import { installClaudeHook, uninstallClaudeHook } from "./integrations/claude-hooks.ts";
import {
  findTopLevelNotify,
  formatNotifyAssignment,
  isOurCodexCommand,
  parseTomlStringArray,
  restoreCodexNotify,
  setCodexNotify,
} from "./integrations/codex-notify.ts";
import { loadHooksState, saveHooksState } from "./integrations/hooks-state.ts";
import { resolveOrcaBin } from "./integrations/orca-watch.ts";
import { resolveVoiceArg, VOICE_PRESETS } from "./voices.ts";

export interface SetupOptions {
  yes?: boolean;
  agents?: string[] | null;
  llmKey?: string;
  llmBaseUrl?: string;
  llmModel?: string;
  tts?: TtsProvider;
  voice?: string;
  uninstall?: boolean;
  dryRun?: boolean;
  noHooks?: boolean;
}

export function normalizeAgentName(name: string): string | null {
  const n = name.trim().toLowerCase();
  if (["claude", "claude-code", "claudecode", "claude_code"].includes(n)) return "claude-code";
  if (n === "codex") return "codex";
  if (n === "orca") return "orca";
  return null;
}

function detectAgents(): string[] {
  const found: string[] = [];
  const claudePath = defaultClaudeSettingsPath();
  if (existsSync(claudePath) || existsSync(dirname(claudePath)) || findBinary("claude")) found.push("claude-code");
  const codexPath = defaultCodexConfigPath();
  if (existsSync(codexPath) || existsSync(dirname(codexPath)) || findBinary("codex")) found.push("codex");
  if (resolveOrcaBin()) found.push("orca");
  return found;
}

function backupOnce(path: string): void {
  const bak = path + ".earful.bak";
  if (existsSync(path) && !existsSync(bak)) {
    try {
      copyFileSync(path, bak);
    } catch {
      // best effort
    }
  }
}

async function uninstallAll(): Promise<void> {
  const state = loadHooksState();
  const results: string[] = [];

  const claudePath = state.claudeCode?.settingsPath || defaultClaudeSettingsPath();
  try {
    const res = uninstallClaudeHook({ settingsPath: claudePath });
    results.push(res.changed ? `✓ 已移除 Claude Code 的 Earful Stop hook（${claudePath}）` : `- ${claudePath} 中没有找到 Earful hook`);
  } catch (err) {
    results.push(`✗ 处理 ${claudePath} 失败：${errorMessage(err)}`);
  }
  delete state.claudeCode;

  if (state.codex) {
    const configPathValue = state.codex.configPath;
    try {
      if (existsSync(configPathValue)) {
        const toml = readFileSync(configPathValue, "utf8");
        const res = restoreCodexNotify(toml, state.codex.previousNotify ?? null);
        if (res.changed) {
          writeFileSync(configPathValue, res.toml);
          results.push(`✓ 已恢复 Codex 的 notify 配置（${configPathValue}）`);
        } else {
          results.push(`- ${configPathValue} 的 notify 已不是 Earful，未做修改`);
        }
      } else {
        results.push(`- ${configPathValue} 不存在，跳过`);
      }
    } catch (err) {
      results.push(`✗ 恢复 ${configPathValue} 失败：${errorMessage(err)}`);
    }
    delete state.codex;
  }

  saveHooksState(state);

  const config = loadConfig();
  if (config.adapters.orca) {
    config.adapters.orca = false;
    saveConfig(config);
    results.push("✓ 已关闭 Orca 自动监听（adapters.orca = false）");
  }
  console.log(results.join("\n"));
}

async function promptConfig(config: EarfulConfig): Promise<void> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const ask = async (label: string, def: string): Promise<string> => {
      const hint = def ? ` [${def}]` : "";
      const answer = (await rl.question(`${label}${hint}: `)).trim();
      return answer || def;
    };

    const effective = effectiveLlm(config);
    console.log("\n① 大模型（把回答改写成老师风格的讲课稿，OpenAI 兼容接口）");
    if (!config.llm.apiKey && effective.enabled && ["openai", "deepseek", "dashscope"].includes(effective.provider)) {
      console.log(`  检测到环境变量里的 ${effective.provider} Key，直接回车即可沿用。`);
    }
    const keyHint = config.llm.apiKey ? `当前已配置 ${maskSecret(config.llm.apiKey)}，留空保持不变` : "留空则暂时不配置（会直接朗读要点）";
    const keyInput = await ask(`  API Key（${keyHint}）`, "");
    if (keyInput) {
      config.llm.apiKey = keyInput;
      config.llm.enabled = true;
    }
    const baseInput = await ask("  Base URL", config.llm.baseUrl);
    if (baseInput) config.llm.baseUrl = baseInput;
    const modelInput = await ask("  模型", config.llm.model);
    if (modelInput) config.llm.model = modelInput;

    console.log("\n② 语音合成");
    console.log("  auto   = Edge 神经网络语音（免费、需联网；失败自动退回系统语音）");
    console.log("  edge   = 只用 Edge 神经网络语音");
    console.log("  system = 只用本机系统语音（离线，音质一般）");
    console.log("  openai = OpenAI 兼容 /audio/speech 接口（需要自己的 API Key）");
    console.log("  azure  = Azure 语音服务（需要 Key 和区域，如 eastasia）");
    const ttsInput = (await ask("  选择 [auto/edge/system/openai/azure]", config.tts.provider)).toLowerCase();
    if ((TTS_PROVIDERS as readonly string[]).includes(ttsInput)) {
      config.tts.provider = ttsInput as TtsProvider;
    } else if (ttsInput) {
      console.log("  输入无法识别，保持原值。");
    }
    const tts = config.tts;
    if (tts.provider === "openai") {
      const keyHint = tts.apiKey ? `已配置 ${maskSecret(tts.apiKey)}，留空保持不变` : "留空则沿用 OPENAI_API_KEY 环境变量";
      const key = await ask(`  OpenAI TTS API Key（${keyHint}）`, "");
      if (key) tts.apiKey = key;
      const base = await ask("  Base URL", tts.baseUrl);
      if (base) tts.baseUrl = base;
      const model = await ask("  模型（tts-1 / tts-1-hd / gpt-4o-mini-tts）", tts.model);
      if (model) tts.model = model;
      const defaultVoice = /Neural$/i.test(tts.voice) ? "alloy" : tts.voice;
      const voice = await ask("  音色（alloy、coral、nova、sage、shimmer…）", defaultVoice);
      if (voice) tts.voice = voice;
    } else if (tts.provider === "azure") {
      const keyHint = tts.apiKey ? `已配置 ${maskSecret(tts.apiKey)}，留空保持不变` : "必填";
      const key = await ask(`  Azure 语音 Key（${keyHint}）`, "");
      if (key) tts.apiKey = key;
      const region = await ask("  区域（如 eastasia、southeastasia、westus）", tts.region);
      if (region) tts.region = region;
      const voice = await ask("  音色（Azure voice 名，如 zh-CN-XiaoxiaoNeural）", tts.voice);
      if (voice) tts.voice = voice;
    } else if (tts.provider !== "system") {
      console.log("  可选音色（输入序号或 Edge voice 名称；之后可随时用 earful voices try-all 试听）：");
      VOICE_PRESETS.forEach((p, i) => {
        console.log(`    ${String(i + 1).padStart(2)}. ${p.label.padEnd(4)} ${p.name.padEnd(34)} ${p.desc}`);
      });
      const voiceInput = await ask("  音色", tts.voice);
      if (voiceInput) {
        const resolved = resolveVoiceArg(voiceInput);
        if (resolved) tts.voice = resolved;
        else console.log("  输入无法识别，保持原音色（可用 earful voices 查看列表）。");
      }
      const rateInput = await ask("  语速（如 -5%、+0%、+10%）", tts.rate);
      if (/^[+-]\d+%$/.test(rateInput)) tts.rate = rateInput;
      else if (rateInput) console.log("  语速格式应类似 -5%，保持原值。");
    }
  } finally {
    rl.close();
  }
}

export async function runSetup(opts: SetupOptions = {}): Promise<void> {
  if (opts.uninstall) {
    await uninstallAll();
    return;
  }

  const config = loadConfig();
  const state = loadHooksState();

  const explicitAgents = Boolean(opts.agents && opts.agents.length > 0);
  let selected: string[];
  if (explicitAgents) {
    selected = [];
    for (const raw of opts.agents!) {
      const name = normalizeAgentName(raw);
      if (!name) throw new Error(`未知 agent：${raw}（可选 claude-code、codex、orca）`);
      if (!selected.includes(name)) selected.push(name);
    }
  } else {
    selected = detectAgents();
    if (selected.length === 0) {
      selected = ["claude-code", "codex", "orca"];
      console.log("没有自动检测到已安装的 agent，默认按 Claude Code / Codex / Orca 全部接入。");
    }
  }

  if (!opts.yes && !opts.dryRun && process.stdin.isTTY) {
    await promptConfig(config);
  }

  if (opts.llmKey !== undefined) {
    config.llm.apiKey = opts.llmKey.trim();
    config.llm.enabled = true;
  }
  if (opts.llmBaseUrl) config.llm.baseUrl = opts.llmBaseUrl.trim();
  if (opts.llmModel) config.llm.model = opts.llmModel.trim();
  if (opts.tts) config.tts.provider = opts.tts;
  if (opts.voice) config.tts.voice = opts.voice.trim();

  config.adapters.claudeCode = selected.includes("claude-code");
  config.adapters.codex = selected.includes("codex");
  if (explicitAgents) config.adapters.orca = selected.includes("orca");

  console.log("");

  // ---- Claude Code: Stop hook ------------------------------------------------
  if (selected.includes("claude-code") && !opts.noHooks) {
    const settingsPath = defaultClaudeSettingsPath();
    const command = hookCommandLine("claude-code");
    if (opts.dryRun) {
      console.log(`[dry-run] Claude Code Stop hook → ${settingsPath}\n           ${command}`);
    } else {
      try {
        installClaudeHook({ settingsPath, command });
        state.claudeCode = { settingsPath, command, installedAt: Date.now() };
        console.log(`✓ Claude Code：已接入 Stop hook（${settingsPath}）`);
      } catch (err) {
        console.log(`✗ Claude Code：接入失败 — ${errorMessage(err)}`);
      }
    }
  }

  // ---- Codex: notify ---------------------------------------------------------
  if (selected.includes("codex") && !opts.noHooks) {
    const codexConfigPath = defaultCodexConfigPath();
    const command = hookCommandArray("codex");
    if (opts.dryRun) {
      console.log(`[dry-run] Codex notify → ${codexConfigPath}\n           ${formatNotifyAssignment(command)}`);
    } else {
      try {
        mkdirSync(dirname(codexConfigPath), { recursive: true });
        const toml = existsSync(codexConfigPath) ? readFileSync(codexConfigPath, "utf8") : "";
        const loc = findTopLevelNotify(toml);
        let previousNotify: string[] | null = null;
        if (loc) {
          const current = parseTomlStringArray(loc.valueText);
          if (isOurCodexCommand(current)) {
            previousNotify = state.codex?.configPath === codexConfigPath ? state.codex.previousNotify : null;
          } else {
            previousNotify = current;
          }
        }
        const result = setCodexNotify(toml, command);
        backupOnce(codexConfigPath);
        writeFileSync(codexConfigPath, result.toml);
        state.codex = { configPath: codexConfigPath, command, previousNotify, installedAt: Date.now() };
        const suffix =
          previousNotify && previousNotify.length > 0 ? "（已保留原有的 notify，事件会继续转交给它）" : "";
        console.log(`✓ Codex：已接入 notify（${codexConfigPath}）${suffix}`);
      } catch (err) {
        console.log(
          `✗ Codex：接入失败 — ${errorMessage(err)}\n  可手动在 ${codexConfigPath} 顶部添加：\n    ${formatNotifyAssignment(command)}`,
        );
      }
    }
  }

  // ---- Orca: daemon-side watcher ----------------------------------------------
  if (selected.includes("orca")) {
    const bin = resolveOrcaBin();
    if (opts.dryRun) {
      console.log(`[dry-run] Orca：守护进程会监听 Orca 会话完成事件（${bin ?? "未找到 orca CLI"}）`);
    } else if (bin) {
      console.log(`✓ Orca：守护进程会自动监听 Orca 会话完成事件（${bin}）`);
    } else {
      console.log("! Orca：未找到 orca CLI。安装 Orca 或设置 EARFUL_ORCA_BIN 后，守护进程启动时会自动生效。");
    }
  }

  if (!opts.dryRun) {
    saveConfig(config);
    saveHooksState(state);
    const reloaded = await notifyDaemonReload(config);
    if (reloaded) console.log("\n守护进程正在运行，新配置已即时生效。");
  }

  console.log(`\n配置位置：${configPath()}`);
  if (!opts.dryRun) {
    const llm = effectiveLlm(config);
    console.log(
      llm.enabled
        ? `大模型：${llm.provider} · ${llm.model} · ${llm.baseUrl}`
        : "大模型：未配置（当前会直接朗读回答要点；运行 earful setup 配置 Key 后可获得老师式讲解）",
    );
    const effectiveTts = process.env.EARFUL_TTS_PROVIDER || config.tts.provider;
    console.log(`语音：${effectiveTts} · ${config.tts.voice}`);
    console.log("\n试一下：           earful \"这是一段测试文字，看看我能不能开口讲话。\"");
    console.log("打开字幕面板：     earful hud");
    console.log("挑选音色：         earful voices try-all");
    console.log("开机自启：         earful autostart on");
    console.log("检查环境：         earful doctor");
  }
}
