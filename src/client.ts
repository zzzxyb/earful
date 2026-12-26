import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { ensureToken, type EarfulConfig } from "./core/config.ts";
import { errorMessage } from "./core/log.ts";
import type { ControlAction, HistoryItem, RecentSummary, SessionSnapshot, Utterance } from "./core/types.ts";
import { NAME, VERSION } from "./version.ts";

export interface HealthInfo {
  ok: boolean;
  name: string;
  version: string;
  pid: number;
  uptimeMs?: number;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function baseUrl(port: number): string {
  return `http://127.0.0.1:${port}`;
}

export async function healthCheck(port: number, timeoutMs = 400): Promise<HealthInfo | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl(port)}/health`, { signal: controller.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as Partial<HealthInfo>;
    if (json && json.ok && json.name === NAME) return json as HealthInfo;
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Command used to re-invoke this same program (compiled binary or `bun src/cli.ts`). */
export function selfCommand(): { cmd: string; args: string[] } {
  const argv1 = process.argv[1];
  const fromSource = Boolean(argv1 && /\.(ts|js|mjs|cjs)$/i.test(argv1) && existsSync(argv1));
  if (fromSource) return { cmd: process.execPath, args: [argv1!] };
  return { cmd: process.execPath, args: [] };
}

export function quoteForShell(arg: string): string {
  if (process.platform === "win32") {
    return /[\s"&|<>^()]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg;
  }
  return /^[A-Za-z0-9_\/.:=@%+,-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`;
}

/** Full command array to invoke `earful hook <name>`. */
export function hookCommandArray(hookName: string): string[] {
  const self = selfCommand();
  return [self.cmd, ...self.args, "hook", hookName];
}

/** Shell command string used in Claude Code settings.json. */
export function hookCommandLine(hookName: string): string {
  return hookCommandArray(hookName).map(quoteForShell).join(" ");
}

/** Make sure a daemon is listening on the configured port, spawning one if needed. */
export async function ensureDaemon(config: EarfulConfig): Promise<void> {
  const port = config.daemon.port;
  if (await healthCheck(port)) return;
  const self = selfCommand();
  try {
    const child = spawn(self.cmd, [...self.args, "daemon"], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      env: process.env,
    });
    child.on("error", () => {});
    child.unref();
  } catch (err) {
    throw new Error(`无法启动守护进程：${errorMessage(err)}`);
  }
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 120));
    if (await healthCheck(port)) return;
  }
  throw new Error(`守护进程没有在端口 ${port} 启动，请查看日志：~/.earful/earful.log`);
}

export async function apiRequest<T>(
  config: EarfulConfig,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  timeoutMs = 10_000,
): Promise<T> {
  const token = ensureToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let res: Response;
    try {
      res = await fetch(`${baseUrl(config.daemon.port)}${path}`, {
        method,
        headers: {
          "x-earful-token": token,
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      throw new ApiError(`无法连接 Earful 守护进程：${errorMessage(err)}`, 0);
    }
    let json: { ok?: boolean; error?: string } | null = null;
    try {
      json = (await res.json()) as { ok?: boolean; error?: string };
    } catch {
      json = null;
    }
    if (!res.ok || (json && json.ok === false)) {
      throw new ApiError(json?.error || `请求失败（HTTP ${res.status}）`, res.status);
    }
    return json as T;
  } finally {
    clearTimeout(timer);
  }
}

export interface SendResult {
  ok: boolean;
  sessionId: string | null;
  deduped: boolean;
  cached: boolean;
}

export async function sendUtterance(config: EarfulConfig, utterance: Utterance): Promise<SendResult> {
  await ensureDaemon(config);
  return apiRequest<SendResult>(config, "POST", "/api/utterance", utterance, 15_000);
}

export async function sendControl(config: EarfulConfig, action: ControlAction): Promise<{ ok: boolean }> {
  await ensureDaemon(config);
  return apiRequest<{ ok: boolean }>(config, "POST", "/api/control", { action }, 10_000);
}

export interface StatusResponse {
  ok: boolean;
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

export async function getStatus(config: EarfulConfig): Promise<StatusResponse> {
  return apiRequest<StatusResponse>(config, "GET", "/api/status", undefined, 5000);
}

/** Tell a running daemon to pick up a config.json change right away (no-op if it is not running). */
export async function notifyDaemonReload(config: EarfulConfig): Promise<boolean> {
  if (!(await healthCheck(config.daemon.port, 250))) return false;
  try {
    await apiRequest(config, "POST", "/api/reload", {}, 3000);
    return true;
  } catch {
    return false;
  }
}

export async function getHistory(config: EarfulConfig): Promise<HistoryItem[]> {
  const res = await apiRequest<{ ok: boolean; history: HistoryItem[] }>(config, "GET", "/api/history", undefined, 5000);
  return res.history || [];
}

export function hudUrl(config: EarfulConfig, token: string): string {
  return `${baseUrl(config.daemon.port)}/?token=${encodeURIComponent(token)}`;
}

export function versionLine(): string {
  return `${NAME} ${VERSION}`;
}
