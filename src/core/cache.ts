import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scriptCacheDir, sha1 } from "./config.ts";

export interface CachedScript {
  script: string;
  question?: string;
  createdAt: number;
  model: string;
}

export function scriptCacheKey(parts: Array<string | undefined>): string {
  return sha1(parts.map((p) => p ?? "").join("|"));
}

export function readScriptCache(key: string): CachedScript | null {
  try {
    const path = join(scriptCacheDir(), `${key}.json`);
    if (!existsSync(path)) return null;
    const parsed = JSON.parse(readFileSync(path, "utf8")) as CachedScript;
    if (!parsed || typeof parsed.script !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeScriptCache(key: string, entry: CachedScript): void {
  try {
    mkdirSync(scriptCacheDir(), { recursive: true });
    const path = join(scriptCacheDir(), `${key}.json`);
    writeFileSync(path, JSON.stringify(entry), { mode: 0o600 });
  } catch {
    // cache failures must not break anything
  }
}
