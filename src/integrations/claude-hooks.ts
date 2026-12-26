import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { errorMessage } from "../core/log.ts";

export const CLAUDE_HOOK_MARKER = /\bhook\s+claude-code\b/;

interface HookCommand {
  type?: string;
  command?: string;
  timeout?: number;
  [key: string]: unknown;
}

interface HookGroup {
  matcher?: string;
  hooks?: HookCommand[];
  [key: string]: unknown;
}

export interface ClaudeSettings {
  hooks?: Record<string, HookGroup[]>;
  [key: string]: unknown;
}

export function isClaudeHookCommand(command: unknown): boolean {
  return typeof command === "string" && CLAUDE_HOOK_MARKER.test(command);
}

function readSettings(path: string): ClaudeSettings {
  if (!existsSync(path)) return {};
  const raw = readFileSync(path, "utf8");
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as ClaudeSettings;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (err) {
    throw new Error(`无法解析 ${path}：${errorMessage(err)}`);
  }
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

function stripOurHooks(groups: HookGroup[]): HookGroup[] {
  const out: HookGroup[] = [];
  for (const group of groups) {
    if (!group || typeof group !== "object") continue;
    const hooks = Array.isArray(group.hooks) ? group.hooks : [];
    const filtered = hooks.filter((h) => !isClaudeHookCommand(h?.command));
    if (filtered.length > 0) out.push({ ...group, hooks: filtered });
  }
  return out;
}

export function isClaudeHookInstalled(settingsPath: string): boolean {
  try {
    const settings = readSettings(settingsPath);
    return (settings.hooks?.Stop ?? []).some((g) => (g.hooks ?? []).some((h) => isClaudeHookCommand(h?.command)));
  } catch {
    return false;
  }
}

/** Add our Stop hook to Claude Code's settings.json without disturbing other hooks. */
export function installClaudeHook(opts: { settingsPath: string; command: string }): { changed: boolean } {
  const { settingsPath, command } = opts;
  mkdirSync(dirname(settingsPath), { recursive: true });
  const settings = readSettings(settingsPath);
  const before = JSON.stringify(settings);
  backupOnce(settingsPath);

  const hooks = settings.hooks && typeof settings.hooks === "object" ? settings.hooks : {};
  const stop = stripOurHooks(Array.isArray(hooks.Stop) ? hooks.Stop : []);
  stop.push({ hooks: [{ type: "command", command, timeout: 60 }] });
  hooks.Stop = stop;
  settings.hooks = hooks;

  writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + "\n");
  return { changed: JSON.stringify(settings) !== before };
}

/** Remove our Stop hook from Claude Code's settings.json, keeping everything else. */
export function uninstallClaudeHook(opts: { settingsPath: string }): { changed: boolean } {
  const { settingsPath } = opts;
  if (!existsSync(settingsPath)) return { changed: false };
  const settings = readSettings(settingsPath);
  if (!settings.hooks || !Array.isArray(settings.hooks.Stop)) return { changed: false };
  const before = JSON.stringify(settings);

  const stop = stripOurHooks(settings.hooks.Stop);
  if (stop.length > 0) settings.hooks.Stop = stop;
  else delete settings.hooks.Stop;
  if (Object.keys(settings.hooks).length === 0) delete settings.hooks;

  const changed = JSON.stringify(settings) !== before;
  if (changed) writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + "\n");
  return { changed };
}
