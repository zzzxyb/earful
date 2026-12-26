import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { hookCommandArray, hookCommandLine } from "./client.ts";
import { defaultClaudeSettingsPath, defaultCodexConfigPath, type EarfulConfig } from "./core/config.ts";
import { errorMessage } from "./core/log.ts";
import { findBinary } from "./core/proc.ts";
import { installClaudeHook, isClaudeHookInstalled, uninstallClaudeHook } from "./integrations/claude-hooks.ts";
import {
  findTopLevelNotify,
  isOurCodexCommand,
  parseTomlStringArray,
  readCodexNotify,
  restoreCodexNotify,
  setCodexNotify,
} from "./integrations/codex-notify.ts";
import { loadHooksState, saveHooksState } from "./integrations/hooks-state.ts";
import { resolveOrcaBin } from "./integrations/orca-watch.ts";

export type AgentId = "claude-code" | "codex" | "orca";

export interface AgentStatus {
  id: AgentId;
  name: string;
  available: boolean;
  enabled: boolean;
  detail: string;
  configPath?: string;
}

export interface AgentActionResult {
  ok: boolean;
  message: string;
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

function codexHookInstalled(configPath: string): boolean {
  if (!existsSync(configPath)) return false;
  try {
    return isOurCodexCommand(readCodexNotify(readFileSync(configPath, "utf8")));
  } catch {
    return false;
  }
}

export function getAgentStatuses(config: EarfulConfig): AgentStatus[] {
  const claudePath = defaultClaudeSettingsPath();
  const claudeAvailable = existsSync(claudePath) || existsSync(dirname(claudePath)) || Boolean(findBinary("claude"));
  const claudeInstalled = isClaudeHookInstalled(claudePath);

  const codexPath = defaultCodexConfigPath();
  const codexAvailable = existsSync(codexPath) || existsSync(dirname(codexPath)) || Boolean(findBinary("codex"));
  const codexInstalled = codexHookInstalled(codexPath);

  const orcaBin = resolveOrcaBin();
  const orcaEnabled = config.adapters.orca;

  return [
    {
      id: "claude-code",
      name: "Claude Code",
      available: claudeAvailable,
      enabled: claudeInstalled,
      configPath: claudePath,
      detail: claudeInstalled
        ? "已接入 Stop hook，回答结束后自动讲解"
        : claudeAvailable
          ? "检测到 Claude Code，点击接入即可"
          : "未检测到 Claude Code（仍然可以接入，装好后即生效）",
    },
    {
      id: "codex",
      name: "Codex",
      available: codexAvailable,
      enabled: codexInstalled,
      configPath: codexPath,
      detail: codexInstalled
        ? "已接入 notify（原有 notify 会保留并继续收到转发）"
        : codexAvailable
          ? "检测到 Codex，点击接入即可"
          : "未检测到 Codex（仍然可以接入，装好后即生效）",
    },
    {
      id: "orca",
      name: "Orca",
      available: Boolean(orcaBin),
      enabled: orcaEnabled,
      configPath: orcaBin ?? undefined,
      detail: orcaBin
        ? orcaEnabled
          ? `自动监听 Orca 会话完成事件（每 ${config.adapters.orcaPollMs}ms 检查一次）`
          : "已找到 Orca CLI，当前未开启自动监听"
        : "未找到 orca CLI；安装 Orca 或设置 EARFUL_ORCA_BIN 后可用",
    },
  ];
}

export function installClaudeAgent(): AgentActionResult {
  try {
    const settingsPath = defaultClaudeSettingsPath();
    const command = hookCommandLine("claude-code");
    installClaudeHook({ settingsPath, command });
    const state = loadHooksState();
    state.claudeCode = { settingsPath, command, installedAt: Date.now() };
    saveHooksState(state);
    return { ok: true, message: "已接入 Claude Code（Stop hook），原配置已备份为 settings.json.earful.bak" };
  } catch (err) {
    return { ok: false, message: `接入 Claude Code 失败：${errorMessage(err)}` };
  }
}

export function uninstallClaudeAgent(): AgentActionResult {
  const state = loadHooksState();
  const settingsPath = state.claudeCode?.settingsPath || defaultClaudeSettingsPath();
  try {
    const res = uninstallClaudeHook({ settingsPath });
    delete state.claudeCode;
    saveHooksState(state);
    return { ok: true, message: res.changed ? "已断开 Claude Code，原有 hook 保持不变" : "Claude Code 本来就没有接入" };
  } catch (err) {
    return { ok: false, message: `断开 Claude Code 失败：${errorMessage(err)}` };
  }
}

export function installCodexAgent(): AgentActionResult {
  try {
    const configPath = defaultCodexConfigPath();
    mkdirSync(dirname(configPath), { recursive: true });
    const toml = existsSync(configPath) ? readFileSync(configPath, "utf8") : "";
    const state = loadHooksState();
    const command = hookCommandArray("codex");
    const loc = findTopLevelNotify(toml);
    let previousNotify: string[] | null = null;
    if (loc) {
      const current = parseTomlStringArray(loc.valueText);
      if (isOurCodexCommand(current)) {
        previousNotify = state.codex?.configPath === configPath ? state.codex.previousNotify : null;
      } else {
        previousNotify = current;
      }
    }
    const result = setCodexNotify(toml, command);
    backupOnce(configPath);
    writeFileSync(configPath, result.toml);
    state.codex = { configPath, command, previousNotify, installedAt: Date.now() };
    saveHooksState(state);
    const suffix = previousNotify && previousNotify.length > 0 ? "（保留了原有 notify，事件会继续转交）" : "";
    return { ok: true, message: `已接入 Codex${suffix}，原配置已备份为 config.toml.earful.bak` };
  } catch (err) {
    return { ok: false, message: `接入 Codex 失败：${errorMessage(err)}` };
  }
}

export function uninstallCodexAgent(): AgentActionResult {
  const state = loadHooksState();
  if (!state.codex) return { ok: true, message: "Codex 本来就没有接入" };
  const { configPath, previousNotify } = state.codex;
  try {
    if (existsSync(configPath)) {
      const toml = readFileSync(configPath, "utf8");
      const res = restoreCodexNotify(toml, previousNotify ?? null);
      if (res.changed) writeFileSync(configPath, res.toml);
    }
    delete state.codex;
    saveHooksState(state);
    return { ok: true, message: "已断开 Codex，原 notify 已恢复" };
  } catch (err) {
    return { ok: false, message: `断开 Codex 失败：${errorMessage(err)}` };
  }
}
