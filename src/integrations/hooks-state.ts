import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { earfulHome, hooksStatePath } from "../core/config.ts";

export interface HooksState {
  claudeCode?: {
    settingsPath: string;
    command: string;
    installedAt: number;
  };
  codex?: {
    configPath: string;
    command: string[];
    previousNotify: string[] | null;
    installedAt: number;
  };
}

export function loadHooksState(): HooksState {
  try {
    const path = hooksStatePath();
    if (!existsSync(path)) return {};
    const parsed = JSON.parse(readFileSync(path, "utf8")) as HooksState;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveHooksState(state: HooksState): void {
  try {
    mkdirSync(earfulHome(), { recursive: true });
    const path = hooksStatePath();
    writeFileSync(path, JSON.stringify(state, null, 2) + "\n", { mode: 0o600 });
  } catch {
    // best effort
  }
}

export function hooksStateDir(): string {
  return dirname(hooksStatePath());
}
