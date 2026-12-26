import { appendFileSync, existsSync, renameSync, statSync } from "node:fs";
import { ensureDir, earfulHome, logPath } from "./config.ts";

const MAX_LOG_BYTES = 1_000_000;

export function logLine(message: string): void {
  const line = `[${new Date().toISOString()}] ${message}\n`;
  try {
    ensureDir(earfulHome());
    const path = logPath();
    if (existsSync(path)) {
      try {
        if (statSync(path).size > MAX_LOG_BYTES) renameSync(path, path + ".1");
      } catch {
        // ignore rotation errors
      }
    }
    appendFileSync(path, line);
  } catch {
    // Logging must never break the product.
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
