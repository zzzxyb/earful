import { spawn, spawnSync } from "node:child_process";
import { accessSync, constants as fsConstants, existsSync, statSync } from "node:fs";
import { delimiter, join } from "node:path";

export interface CaptureResult {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  error?: string;
}

/** Run a command and capture stdout/stderr asynchronously, with a hard timeout. */
export function runCapture(cmd: string, args: string[], timeoutMs = 8000): Promise<CaptureResult> {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timedOut = false;

    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    } catch (err) {
      resolve({
        code: null,
        stdout: "",
        stderr: "",
        timedOut: false,
        error: err instanceof Error ? err.message : String(err),
      });
      return;
    }

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
    }, timeoutMs);

    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (d: string) => {
      if (stdout.length < 4_000_000) stdout += d;
    });
    child.stderr?.on("data", (d: string) => {
      if (stderr.length < 200_000) stderr += d;
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr, timedOut, error: err.message });
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

/** Run a command synchronously (for clipboard reads and other tiny operations). */
export function runCaptureSync(cmd: string, args: string[], timeoutMs = 2000): CaptureResult {
  const res = spawnSync(cmd, args, {
    encoding: "utf8",
    timeout: timeoutMs,
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
  });
  return {
    code: res.status,
    stdout: typeof res.stdout === "string" ? res.stdout : "",
    stderr: typeof res.stderr === "string" ? res.stderr : "",
    timedOut: Boolean((res.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT"),
    error: res.error ? res.error.message : undefined,
  };
}

/**
 * Find an executable on PATH (or verify an absolute path exists).
 * Pure filesystem checks: no child processes are spawned, which keeps repeated lookups
 * fast on Windows (where spawning `where` per candidate made `earful setup` very slow).
 */
export function findBinary(name: string, extraPaths: string[] = []): string | null {
  const hasPathSeparator = name.includes("/") || name.includes("\\");
  if (!hasPathSeparator && typeof Bun !== "undefined" && typeof Bun.which === "function") {
    const found = Bun.which(name);
    if (found) return found;
  }

  const candidates: string[] = [];
  if (hasPathSeparator) {
    candidates.push(name);
  } else {
    const pathEnv = process.env.PATH || process.env.Path || "";
    const dirs = pathEnv.split(delimiter).filter(Boolean);
    if (process.platform === "win32") {
      const pathExt = (process.env.PATHEXT || ".COM;.EXE;.BAT;.CMD")
        .split(";")
        .map((e) => e.trim())
        .filter(Boolean);
      const names = new Set<string>([name]);
      for (const ext of pathExt) {
        if (!name.toLowerCase().endsWith(ext.toLowerCase())) names.add(name + ext);
      }
      for (const dir of dirs) {
        for (const candidateName of names) candidates.push(join(dir, candidateName));
      }
    } else {
      for (const dir of dirs) candidates.push(join(dir, name));
    }
  }
  candidates.push(...extraPaths);

  for (const candidate of candidates) {
    try {
      if (!existsSync(candidate)) continue;
      if (!statSync(candidate).isFile()) continue;
      if (process.platform !== "win32") accessSync(candidate, fsConstants.X_OK);
      return candidate;
    } catch {
      // keep looking
    }
  }
  return null;
}
