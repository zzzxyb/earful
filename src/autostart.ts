import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { selfCommand } from "./client.ts";
import { earfulHome } from "./core/config.ts";
import { findBinary } from "./core/proc.ts";

export const AUTOSTART_LABEL = "com.earful.tray";
export const WINDOWS_RUN_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
export const WINDOWS_RUN_VALUE = "Earful";
export const LINUX_SERVICE_NAME = "earful-daemon.service";

export interface AutostartStatus {
  supported: boolean;
  enabled: boolean;
  path: string;
  detail: string;
}

export interface AutostartResult {
  ok: boolean;
  message: string;
}

// ---------------------------------------------------------------- rendering

function xmlEscape(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function launchAgentPath(home: string = homedir()): string {
  return join(home, "Library", "LaunchAgents", `${AUTOSTART_LABEL}.plist`);
}

export function renderLaunchAgentPlist(
  command: string[],
  opts: { logPath: string; earfulHome?: string },
): string {
  const args = command.map((arg) => `    <string>${xmlEscape(arg)}</string>`).join("\n");
  const envBlock = opts.earfulHome
    ? `  <key>EnvironmentVariables</key>
  <dict>
    <key>EARFUL_HOME</key>
    <string>${xmlEscape(opts.earfulHome)}</string>
  </dict>
`
    : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${AUTOSTART_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args}
  </array>
${envBlock}  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <false/>
  <key>StandardOutPath</key>
  <string>${xmlEscape(opts.logPath)}</string>
  <key>StandardErrorPath</key>
  <string>${xmlEscape(opts.logPath)}</string>
</dict>
</plist>
`;
}

function windowsArg(arg: string): string {
  if (/[\s"]/.test(arg)) return '"' + arg.replace(/"/g, '\\"') + '"';
  return arg;
}

/** Command line stored in HKCU\...\Run (executable + args). */
export function formatWindowsRunValue(command: string[]): string {
  return command.map(windowsArg).join(" ");
}

function systemdArg(arg: string): string {
  if (/[\s"'\\]/.test(arg)) {
    return '"' + arg.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
  }
  return arg;
}

export function linuxServicePath(home: string = homedir()): string {
  const base = process.env.XDG_CONFIG_HOME || join(home, ".config");
  return join(base, "systemd", "user", LINUX_SERVICE_NAME);
}

export function linuxXdgAutostartPath(home: string = homedir()): string {
  const base = process.env.XDG_CONFIG_HOME || join(home, ".config");
  return join(base, "autostart", "earful.desktop");
}

export function renderSystemdUnit(command: string[]): string {
  const execStart = [...command, "daemon"].map(systemdArg).join(" ");
  return `[Unit]
Description=Earful daemon (spoken teacher-style summaries)
After=graphical-session.target

[Service]
Type=simple
ExecStart=${execStart}
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
`;
}

export function renderXdgDesktop(command: string[]): string {
  const exec = [...command, "daemon"].map(windowsArg).join(" ");
  return `[Desktop Entry]
Type=Application
Name=Earful
Comment=Turn AI answers into spoken explanations
Exec=${exec}
Terminal=false
X-GNOME-Autostart-enabled=true
`;
}

// ---------------------------------------------------------------- helpers

function run(cmd: string, args: string[], timeoutMs = 8000): { code: number | null; stdout: string; stderr: string } {
  const res = spawnSync(cmd, args, { encoding: "utf8", timeout: timeoutMs, windowsHide: true });
  return {
    code: res.status,
    stdout: typeof res.stdout === "string" ? res.stdout : "",
    stderr: typeof res.stderr === "string" ? res.stderr : "",
  };
}

function currentCommand(): string[] {
  const self = selfCommand();
  return [self.cmd, ...self.args];
}

function macUid(): number {
  return typeof process.getuid === "function" ? process.getuid() : 501;
}

// ---------------------------------------------------------------- status

export function getAutostartStatus(home: string = homedir()): AutostartStatus {
  if (process.platform === "darwin") {
    const path = launchAgentPath(home);
    const enabled = existsSync(path);
    let loaded = false;
    if (enabled) {
      loaded = run("launchctl", ["print", `gui/${macUid()}/${AUTOSTART_LABEL}`], 4000).code === 0;
    }
    return {
      supported: true,
      enabled,
      path,
      detail: enabled
        ? loaded
          ? "已开启（并已在 launchd 加载）"
          : "plist 已存在（下次登录生效）"
        : "未开启",
    };
  }

  if (process.platform === "win32") {
    const res = run("reg", ["query", WINDOWS_RUN_KEY, "/v", WINDOWS_RUN_VALUE], 4000);
    return {
      supported: true,
      enabled: res.code === 0,
      path: `${WINDOWS_RUN_KEY}\\${WINDOWS_RUN_VALUE}`,
      detail: res.code === 0 ? "已开启（当前用户登录时启动）" : "未开启",
    };
  }

  const unitPath = linuxServicePath(home);
  const desktopPath = linuxXdgAutostartPath(home);
  const hasSystemd = Boolean(findBinary("systemctl")) && existsSync(unitPath);
  const enabled = hasSystemd || existsSync(desktopPath);
  return {
    supported: true,
    enabled,
    path: hasSystemd ? unitPath : desktopPath,
    detail: enabled ? "已开启（登录后自动启动守护进程）" : "未开启",
  };
}

// ---------------------------------------------------------------- enable / disable

export function enableAutostart(): AutostartResult {
  const command = currentCommand();

  if (process.platform === "darwin") {
    const path = launchAgentPath();
    const logPath = join(earfulHome(), "autostart.log");
    try {
      mkdirSync(dirname(path), { recursive: true });
      mkdirSync(earfulHome(), { recursive: true });
      writeFileSync(
        path,
        renderLaunchAgentPlist(command, {
          logPath,
          earfulHome: process.env.EARFUL_HOME || undefined,
        }),
      );
    } catch (err) {
      return { ok: false, message: `写入 LaunchAgent 失败：${err instanceof Error ? err.message : String(err)}` };
    }
    const domain = `gui/${macUid()}`;
    run("launchctl", ["bootout", domain, path]);
    const boot = run("launchctl", ["bootstrap", domain, path]);
    if (boot.code !== 0) {
      const load = run("launchctl", ["load", "-w", path]);
      if (load.code !== 0) {
        return {
          ok: false,
          message: `plist 已写入 ${path}，但 launchctl 加载失败：${(boot.stderr || load.stderr || "").trim().slice(0, 200)}`,
        };
      }
    }
    return { ok: true, message: `已开启登录自启：${path}\n登录后会自动运行 earful tray（守护进程 + 菜单栏助手）。` };
  }

  if (process.platform === "win32") {
    const value = formatWindowsRunValue([...command, "tray"]);
    const res = run("reg", ["add", WINDOWS_RUN_KEY, "/v", WINDOWS_RUN_VALUE, "/t", "REG_SZ", "/d", value, "/f"]);
    if (res.code !== 0) {
      return { ok: false, message: `写入注册表失败：${(res.stderr || res.stdout || "").trim().slice(0, 200)}` };
    }
    return { ok: true, message: `已开启登录自启（注册表 ${WINDOWS_RUN_KEY}\\${WINDOWS_RUN_VALUE}）。\n登录后会自动运行 earful tray。` };
  }

  // Linux: prefer a systemd user service; fall back to an XDG autostart entry.
  const unitPath = linuxServicePath();
  const desktopPath = linuxXdgAutostartPath();
  if (findBinary("systemctl")) {
    try {
      mkdirSync(dirname(unitPath), { recursive: true });
      writeFileSync(unitPath, renderSystemdUnit(command));
    } catch (err) {
      return { ok: false, message: `写入 systemd 服务失败：${err instanceof Error ? err.message : String(err)}` };
    }
    const reload = run("systemctl", ["--user", "daemon-reload"]);
    const enable = run("systemctl", ["--user", "enable", "--now", LINUX_SERVICE_NAME]);
    if (enable.code === 0) {
      return {
        ok: true,
        message: `已开启登录自启：systemd 用户服务 ${LINUX_SERVICE_NAME}\n登录后会自动启动 earful daemon（Linux 无托盘助手；热键请绑定 earful --force --source clipboard）。`,
      };
    }
    // Some minimal environments lack a running user systemd instance: fall back to XDG autostart.
    try {
      rmSync(unitPath, { force: true });
    } catch {
      // ignore
    }
    void reload;
  }
  try {
    mkdirSync(dirname(desktopPath), { recursive: true });
    writeFileSync(desktopPath, renderXdgDesktop(command));
  } catch (err) {
    return { ok: false, message: `写入 XDG autostart 失败：${err instanceof Error ? err.message : String(err)}` };
  }
  return {
    ok: true,
    message: `已开启登录自启：${desktopPath}\n登录后会自动启动 earful daemon。`,
  };
}

export function disableAutostart(): AutostartResult {
  if (process.platform === "darwin") {
    const path = launchAgentPath();
    if (!existsSync(path)) return { ok: true, message: "登录自启本来就是关闭的。" };
    const domain = `gui/${macUid()}`;
    const boot = run("launchctl", ["bootout", domain, path]);
    if (boot.code !== 0) run("launchctl", ["unload", "-w", path]);
    try {
      rmSync(path, { force: true });
    } catch (err) {
      return { ok: false, message: `删除 ${path} 失败：${err instanceof Error ? err.message : String(err)}` };
    }
    return { ok: true, message: `已关闭登录自启并移除 ${path}。` };
  }

  if (process.platform === "win32") {
    const res = run("reg", ["delete", WINDOWS_RUN_KEY, "/v", WINDOWS_RUN_VALUE, "/f"]);
    if (res.code !== 0) return { ok: true, message: "登录自启本来就是关闭的。" };
    return { ok: true, message: "已关闭登录自启（已删除注册表启动项）。" };
  }

  const unitPath = linuxServicePath();
  const desktopPath = linuxXdgAutostartPath();
  const removed: string[] = [];
  if (existsSync(unitPath)) {
    run("systemctl", ["--user", "disable", "--now", LINUX_SERVICE_NAME]);
    try {
      rmSync(unitPath, { force: true });
      removed.push(unitPath);
    } catch {
      // ignore
    }
    run("systemctl", ["--user", "daemon-reload"]);
  }
  if (existsSync(desktopPath)) {
    try {
      rmSync(desktopPath, { force: true });
      removed.push(desktopPath);
    } catch {
      // ignore
    }
  }
  if (removed.length === 0) return { ok: true, message: "登录自启本来就是关闭的。" };
  return { ok: true, message: `已关闭登录自启并移除：${removed.join("、")}` };
}
