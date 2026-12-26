import { spawn } from "node:child_process";
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { selfCommand } from "../client.ts";
import { binDir, earfulHome, ensureDir, sha1, trayPidPath } from "../core/config.ts";
import { errorMessage } from "../core/log.ts";
import { findBinary, runCapture } from "../core/proc.ts";
import macosHelperSource from "./earful-tray.swift" with { type: "text" };
import windowsHelperSource from "./earful-tray.ps1" with { type: "text" };

export interface TrayStartResult {
  ok: boolean;
  message: string;
}

/** The command line that launches this earful installation, as a JSON array for helpers. */
export function trayCommandJson(): string {
  const self = selfCommand();
  return JSON.stringify([self.cmd, ...self.args]);
}

export function readTrayPid(): number | null {
  try {
    const path = trayPidPath();
    if (!existsSync(path)) return null;
    const pid = Number(readFileSync(path, "utf8").trim());
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException | null)?.code === "EPERM";
  }
}

export function isTrayRunning(): number | null {
  const pid = readTrayPid();
  if (pid !== null && isProcessAlive(pid)) return pid;
  return null;
}

function clearPidFile(): void {
  try {
    rmSync(trayPidPath(), { force: true });
  } catch {
    // ignore
  }
}

export function stopTray(): boolean {
  const pid = readTrayPid();
  clearPidFile();
  if (pid === null || !isProcessAlive(pid)) return false;
  try {
    process.kill(pid, "SIGTERM");
    return true;
  } catch {
    return false;
  }
}

async function waitForPidFile(timeoutMs = 2000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (isTrayRunning() !== null) return true;
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  return false;
}

async function startMacTray(): Promise<TrayStartResult> {
  const swiftc = findBinary("swiftc");
  if (!swiftc) {
    return {
      ok: false,
      message:
        "没有找到 swiftc（Xcode Command Line Tools）。请先运行 `xcode-select --install` 再重试；" +
        "也可以临时用系统快捷键（快捷指令 / Raycast）绑定命令：earful --force --source clipboard",
    };
  }

  ensureDir(binDir());
  const binPath = join(binDir(), `earful-tray-${sha1(macosHelperSource).slice(0, 10)}`);
  if (!existsSync(binPath)) {
    const srcPath = binPath + ".swift";
    writeFileSync(srcPath, macosHelperSource);
    const res = await runCapture(
      swiftc,
      ["-O", "-o", binPath, srcPath, "-framework", "AppKit", "-framework", "Carbon"],
      120_000,
    );
    if (res.code !== 0 || !existsSync(binPath)) {
      try {
        rmSync(binPath, { force: true });
      } catch {
        // ignore
      }
      const detail = (res.stderr || res.error || `exit ${res.code}`).trim().slice(0, 600);
      return { ok: false, message: `编译菜单栏助手失败：${detail}` };
    }
    try {
      chmodSync(binPath, 0o755);
    } catch {
      // ignore
    }
  }

  const pidFile = trayPidPath();
  try {
    const child = spawn(binPath, [], {
      detached: true,
      stdio: "ignore",
      env: {
        ...process.env,
        EARFUL_CMD_JSON: trayCommandJson(),
        EARFUL_PID_FILE: pidFile,
        EARFUL_HOME: earfulHome(),
      },
    });
    child.on("error", () => {});
    child.unref();
  } catch (err) {
    return { ok: false, message: `启动菜单栏助手失败：${errorMessage(err)}` };
  }

  if (!(await waitForPidFile())) {
    return { ok: false, message: "菜单栏助手启动失败（没有生成 pid 文件），请检查系统日志后重试。" };
  }
  return {
    ok: true,
    message: "🎧 菜单栏图标已出现：点击图标操作，或按 ⌥⇧S 讲解剪贴板里的回答。停止助手：earful tray stop",
  };
}

async function startWindowsTray(): Promise<TrayStartResult> {
  ensureDir(binDir());
  const scriptPath = join(binDir(), "earful-tray.ps1");
  writeFileSync(scriptPath, windowsHelperSource, "utf8");

  const ps = findBinary("powershell") || findBinary("powershell.exe") || "powershell";
  const pidFile = trayPidPath();
  try {
    const child = spawn(
      ps,
      ["-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", scriptPath],
      {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
        env: {
          ...process.env,
          EARFUL_CMD_JSON: trayCommandJson(),
          EARFUL_PID_FILE: pidFile,
          EARFUL_HOME: earfulHome(),
        },
      },
    );
    child.on("error", () => {});
    child.unref();
  } catch (err) {
    return { ok: false, message: `启动托盘助手失败：${errorMessage(err)}` };
  }

  if (!(await waitForPidFile(4000))) {
    return { ok: false, message: "托盘助手启动失败（没有生成 pid 文件）。可以在 PowerShell 里直接运行脚本查看报错：" + scriptPath };
  }
  return {
    ok: true,
    message: "🎧 托盘图标已出现：点击图标操作，或按 Ctrl+Alt+S 讲解剪贴板里的回答。停止助手：earful tray stop",
  };
}

export async function startTray(): Promise<TrayStartResult> {
  const existing = isTrayRunning();
  if (existing !== null) {
    return { ok: true, message: `菜单栏/托盘助手已经在运行（pid ${existing}）。` };
  }
  clearPidFile();

  if (process.platform === "darwin") return startMacTray();
  if (process.platform === "win32") return startWindowsTray();

  return {
    ok: true,
    message:
      "Linux 桌面环境没有统一的托盘 / 全局热键标准，Earful 在 Linux 上这样用：\n" +
      "  · 复制即讲：earful config set clipboard.watch true（守护进程会监听剪贴板）\n" +
      "  · 全局热键：在系统设置里把任意快捷键绑定到命令  earful --force --source clipboard\n" +
      "  · 字幕面板：earful hud",
  };
}
