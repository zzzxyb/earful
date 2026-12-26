import { createHash, randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export type TtsProvider = "auto" | "edge" | "system" | "openai" | "azure";
export const TTS_PROVIDERS: readonly TtsProvider[] = ["auto", "edge", "system", "openai", "azure"];

export interface EarfulConfig {
  llm: {
    baseUrl: string;
    apiKey: string;
    model: string;
    enabled: boolean;
  };
  tts: {
    provider: TtsProvider;
    voice: string;
    rate: string;
    pitch: string;
    apiKey: string;
    baseUrl: string;
    model: string;
    region: string;
  };
  script: {
    durationSec: number;
    maxAnswerChars: number;
  };
  daemon: {
    port: number;
  };
  playback: {
    interrupt: boolean;
    dedupeWindowSec: number;
  };
  adapters: {
    claudeCode: boolean;
    codex: boolean;
    orca: boolean;
    orcaPollMs: number;
  };
  clipboard: {
    watch: boolean;
    minChars: number;
    pollMs: number;
  };
  cache: {
    enabled: boolean;
    scriptTtlDays: number;
  };
}

export const DEFAULT_PORT = 47821;

export function defaultConfig(): EarfulConfig {
  return {
    llm: {
      baseUrl: "https://api.openai.com/v1",
      apiKey: "",
      model: "gpt-4o-mini",
      enabled: true,
    },
    tts: {
      provider: "auto",
      voice: "zh-CN-XiaoxiaoNeural",
      rate: "-5%",
      pitch: "+0Hz",
      apiKey: "",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini-tts",
      region: "",
    },
    script: {
      durationSec: 60,
      maxAnswerChars: 12000,
    },
    daemon: {
      port: DEFAULT_PORT,
    },
    playback: {
      interrupt: true,
      dedupeWindowSec: 90,
    },
    adapters: {
      claudeCode: true,
      codex: true,
      orca: true,
      orcaPollMs: 1500,
    },
    clipboard: {
      watch: false,
      minChars: 120,
      pollMs: 700,
    },
    cache: {
      enabled: true,
      scriptTtlDays: 7,
    },
  };
}

/** Root directory for all earful state. Override with EARFUL_HOME (useful for tests). */
export function earfulHome(): string {
  return process.env.EARFUL_HOME || join(homedir(), ".earful");
}

export function configPath(): string {
  return join(earfulHome(), "config.json");
}
export function tokenPath(): string {
  return join(earfulHome(), "token");
}
export function pidPath(): string {
  return join(earfulHome(), "daemon.pid");
}
export function logPath(): string {
  return join(earfulHome(), "earful.log");
}
export function historyPath(): string {
  return join(earfulHome(), "history.json");
}
export function lastUtterancePath(): string {
  return join(earfulHome(), "last.json");
}
export function trayPidPath(): string {
  return join(earfulHome(), "tray.pid");
}
export function binDir(): string {
  return join(earfulHome(), "bin");
}
export function hooksStatePath(): string {
  return join(earfulHome(), "hooks.json");
}
export function cacheDir(): string {
  return join(earfulHome(), "cache");
}
export function audioCacheDir(): string {
  return join(cacheDir(), "audio");
}
export function scriptCacheDir(): string {
  return join(cacheDir(), "scripts");
}

export function ensureDir(dir: string): void {
  mkdirSync(dir, { recursive: true });
}

export function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

type Plain = Record<string, unknown>;

function isPlainObject(v: unknown): v is Plain {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Deep-merge a partial config over defaults, keeping only known keys and valid types. */
export function mergeConfig(raw: unknown): EarfulConfig {
  const base = defaultConfig();
  if (!isPlainObject(raw)) return base;

  const llm = isPlainObject(raw.llm) ? raw.llm : {};
  const tts = isPlainObject(raw.tts) ? raw.tts : {};
  const script = isPlainObject(raw.script) ? raw.script : {};
  const daemon = isPlainObject(raw.daemon) ? raw.daemon : {};
  const playback = isPlainObject(raw.playback) ? raw.playback : {};
  const adapters = isPlainObject(raw.adapters) ? raw.adapters : {};
  const clipboard = isPlainObject(raw.clipboard) ? raw.clipboard : {};
  const cache = isPlainObject(raw.cache) ? raw.cache : {};

  if (typeof llm.baseUrl === "string" && llm.baseUrl.trim()) base.llm.baseUrl = llm.baseUrl.trim();
  if (typeof llm.apiKey === "string") base.llm.apiKey = llm.apiKey.trim();
  if (typeof llm.model === "string" && llm.model.trim()) base.llm.model = llm.model.trim();
  if (typeof llm.enabled === "boolean") base.llm.enabled = llm.enabled;

  if (typeof tts.provider === "string" && (TTS_PROVIDERS as readonly string[]).includes(tts.provider)) {
    base.tts.provider = tts.provider as TtsProvider;
  }
  if (typeof tts.voice === "string" && tts.voice.trim()) base.tts.voice = tts.voice.trim();
  if (typeof tts.rate === "string" && /^[+-]\d+%$/.test(tts.rate.trim())) base.tts.rate = tts.rate.trim();
  if (typeof tts.pitch === "string" && /^[+-]\d+(Hz|st|%)$/.test(tts.pitch.trim())) base.tts.pitch = tts.pitch.trim();
  if (typeof tts.apiKey === "string") base.tts.apiKey = tts.apiKey.trim();
  if (typeof tts.baseUrl === "string" && tts.baseUrl.trim()) base.tts.baseUrl = tts.baseUrl.trim();
  if (typeof tts.model === "string" && tts.model.trim()) base.tts.model = tts.model.trim();
  if (typeof tts.region === "string") base.tts.region = tts.region.trim();

  if (typeof script.durationSec === "number") {
    base.script.durationSec = clampInt(script.durationSec, 15, 300, 60);
  }
  if (typeof script.maxAnswerChars === "number") {
    base.script.maxAnswerChars = clampInt(script.maxAnswerChars, 1000, 60000, 12000);
  }

  if (typeof daemon.port === "number") base.daemon.port = clampInt(daemon.port, 1024, 65535, DEFAULT_PORT);
  if (typeof playback.interrupt === "boolean") base.playback.interrupt = playback.interrupt;
  if (typeof playback.dedupeWindowSec === "number") {
    base.playback.dedupeWindowSec = clampInt(playback.dedupeWindowSec, 0, 3600, 90);
  }

  if (typeof adapters.claudeCode === "boolean") base.adapters.claudeCode = adapters.claudeCode;
  if (typeof adapters.codex === "boolean") base.adapters.codex = adapters.codex;
  if (typeof adapters.orca === "boolean") base.adapters.orca = adapters.orca;
  if (typeof adapters.orcaPollMs === "number") {
    base.adapters.orcaPollMs = clampInt(adapters.orcaPollMs, 400, 30000, 1500);
  }

  if (typeof clipboard.watch === "boolean") base.clipboard.watch = clipboard.watch;
  if (typeof clipboard.minChars === "number") {
    base.clipboard.minChars = clampInt(clipboard.minChars, 1, 10000, 120);
  }
  if (typeof clipboard.pollMs === "number") {
    base.clipboard.pollMs = clampInt(clipboard.pollMs, 250, 10000, 700);
  }

  if (typeof cache.enabled === "boolean") base.cache.enabled = cache.enabled;
  if (typeof cache.scriptTtlDays === "number") {
    base.cache.scriptTtlDays = clampInt(cache.scriptTtlDays, 0, 365, 7);
  }

  // Environment overrides for quick tweaking.
  const envPort = process.env.EARFUL_PORT;
  if (envPort && /^\d+$/.test(envPort)) {
    base.daemon.port = clampInt(Number(envPort), 1024, 65535, base.daemon.port);
  }
  const envTts = process.env.EARFUL_TTS_PROVIDER;
  if (envTts && (TTS_PROVIDERS as readonly string[]).includes(envTts)) base.tts.provider = envTts as TtsProvider;
  const envVoice = process.env.EARFUL_TTS_VOICE;
  if (envVoice) base.tts.voice = envVoice;
  const envModel = process.env.EARFUL_LLM_MODEL;
  if (envModel) base.llm.model = envModel;
  const envBase = process.env.EARFUL_LLM_BASE_URL;
  if (envBase) base.llm.baseUrl = envBase;

  return base;
}

export function loadConfig(): EarfulConfig {
  try {
    const path = configPath();
    if (!existsSync(path)) return mergeConfig({});
    return mergeConfig(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    return mergeConfig({});
  }
}

export function saveConfig(config: EarfulConfig): void {
  ensureDir(dirname(configPath()));
  writeFileSync(configPath(), JSON.stringify(config, null, 2) + "\n", { mode: 0o600 });
  try {
    // Ensure existing files get tightened permissions too.
    chmodSync(configPath(), 0o600);
  } catch {
    // best effort (Windows)
  }
}

export interface EffectiveLlm {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
  provider: string;
}

interface EnvProvider {
  keyEnv: string;
  baseUrl: string;
  model: string;
  provider: string;
}

const ENV_PROVIDERS: EnvProvider[] = [
  { keyEnv: "OPENAI_API_KEY", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", provider: "openai" },
  { keyEnv: "DEEPSEEK_API_KEY", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat", provider: "deepseek" },
  {
    keyEnv: "DASHSCOPE_API_KEY",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus",
    provider: "dashscope",
  },
];

/** Resolve the LLM to use: explicit config first, then well-known env vars. */
export function effectiveLlm(config: EarfulConfig): EffectiveLlm {
  if (!config.llm.enabled) {
    return { enabled: false, baseUrl: "", apiKey: "", model: "", provider: "disabled" };
  }
  const explicitKey = config.llm.apiKey || process.env.EARFUL_LLM_API_KEY || "";
  const configIsCustomized =
    config.llm.baseUrl !== defaultConfig().llm.baseUrl || config.llm.model !== defaultConfig().llm.model;

  if (explicitKey) {
    return {
      enabled: true,
      baseUrl: config.llm.baseUrl,
      apiKey: explicitKey,
      model: config.llm.model,
      provider: configIsCustomized ? "custom" : "config",
    };
  }

  for (const p of ENV_PROVIDERS) {
    const key = process.env[p.keyEnv];
    if (!key) continue;
    const useConfigOverrides = configIsCustomized;
    return {
      enabled: true,
      baseUrl: useConfigOverrides ? config.llm.baseUrl : p.baseUrl,
      apiKey: key,
      model: useConfigOverrides ? config.llm.model : p.model,
      provider: p.provider,
    };
  }

  return { enabled: false, baseUrl: "", apiKey: "", model: "", provider: "none" };
}

export function llmSignature(llm: EffectiveLlm, config: EarfulConfig): string {
  if (!llm.enabled) return "fallback";
  return [llm.baseUrl, llm.model, String(config.script.durationSec)].join("|");
}

export function maskSecret(value: string): string {
  if (!value) return "";
  if (value.length <= 8) return "••••";
  return value.slice(0, 3) + "••••" + value.slice(-4);
}

/** Create or read the local API token. */
export function ensureToken(): string {
  ensureDir(earfulHome());
  const path = tokenPath();
  if (existsSync(path)) {
    const existing = readFileSync(path, "utf8").trim();
    if (existing) return existing;
  }
  const token = randomBytes(24).toString("hex");
  writeFileSync(path, token + "\n", { mode: 0o600 });
  return token;
}

export function sha1(text: string): string {
  return createHash("sha1").update(text).digest("hex");
}

export function defaultClaudeSettingsPath(): string {
  if (process.env.EARFUL_CLAUDE_SETTINGS) return process.env.EARFUL_CLAUDE_SETTINGS;
  if (process.env.CLAUDE_CONFIG_DIR) return join(process.env.CLAUDE_CONFIG_DIR, "settings.json");
  return join(homedir(), ".claude", "settings.json");
}

export function defaultCodexConfigPath(): string {
  if (process.env.EARFUL_CODEX_CONFIG) return process.env.EARFUL_CODEX_CONFIG;
  if (process.env.CODEX_HOME) return join(process.env.CODEX_HOME, "config.toml");
  return join(homedir(), ".codex", "config.toml");
}
