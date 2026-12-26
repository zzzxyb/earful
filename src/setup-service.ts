import { getAgentStatuses, type AgentStatus } from "./agent-actions.ts";
import { getAutostartStatus } from "./autostart.ts";
import {
  configPath,
  effectiveLlm,
  maskSecret,
  TTS_PROVIDERS,
  type EarfulConfig,
  type TtsProvider,
} from "./core/config.ts";
import { isTrayRunning, readTrayPid } from "./tray/index.ts";
import { VOICE_PRESETS, type VoicePreset } from "./voices.ts";
import { VERSION } from "./version.ts";

export interface SetupConfigPatch {
  llm?: {
    baseUrl?: string;
    model?: string;
    apiKey?: string;
    clearApiKey?: boolean;
    enabled?: boolean;
  };
  tts?: {
    provider?: string;
    voice?: string;
    rate?: string;
    pitch?: string;
    apiKey?: string;
    clearApiKey?: boolean;
    baseUrl?: string;
    model?: string;
    region?: string;
  };
  clipboard?: {
    watch?: boolean;
    minChars?: number;
  };
  script?: {
    durationSec?: number;
  };
}

export interface SetupStatus {
  version: string;
  configPath: string;
  platform: string;
  llm: {
    enabled: boolean;
    provider: string;
    baseUrl: string;
    model: string;
    hasKey: boolean;
    keyMasked: string;
  };
  tts: {
    provider: TtsProvider;
    voice: string;
    rate: string;
    pitch: string;
    hasKey: boolean;
    keyMasked: string;
    baseUrl: string;
    model: string;
    region: string;
    voices: VoicePreset[];
  };
  agents: AgentStatus[];
  clipboard: { watch: boolean; minChars: number; pollMs: number; watching: boolean };
  autostart: { enabled: boolean; path: string; detail: string };
  tray: { supported: boolean; running: boolean; pid: number | null };
  script: { durationSec: number };
}

export interface SetupStatusOptions {
  clipboardWatching?: boolean;
}

function ttsEffectiveKey(config: EarfulConfig): string {
  if (config.tts.provider === "openai") {
    return config.tts.apiKey || process.env.EARFUL_TTS_API_KEY || process.env.OPENAI_API_KEY || "";
  }
  if (config.tts.provider === "azure") {
    return config.tts.apiKey || process.env.EARFUL_TTS_API_KEY || process.env.AZURE_SPEECH_KEY || "";
  }
  return config.tts.apiKey || "";
}

export function getSetupStatus(config: EarfulConfig, opts: SetupStatusOptions = {}): SetupStatus {
  const llm = effectiveLlm(config);
  const ttsKey = ttsEffectiveKey(config);
  const autostart = getAutostartStatus();
  const trayPid = isTrayRunning();
  return {
    version: VERSION,
    configPath: configPath(),
    platform: process.platform,
    llm: {
      enabled: llm.enabled,
      provider: llm.provider,
      baseUrl: config.llm.baseUrl,
      model: config.llm.model,
      hasKey: Boolean(llm.apiKey),
      keyMasked: maskSecret(llm.apiKey),
    },
    tts: {
      provider: config.tts.provider,
      voice: config.tts.voice,
      rate: config.tts.rate,
      pitch: config.tts.pitch,
      hasKey: Boolean(ttsKey),
      keyMasked: maskSecret(ttsKey),
      baseUrl: config.tts.baseUrl,
      model: config.tts.model,
      region: config.tts.region,
      voices: VOICE_PRESETS,
    },
    agents: getAgentStatuses(config),
    clipboard: {
      watch: config.clipboard.watch,
      minChars: config.clipboard.minChars,
      pollMs: config.clipboard.pollMs,
      watching: Boolean(opts.clipboardWatching),
    },
    autostart: { enabled: autostart.enabled, path: autostart.path, detail: autostart.detail },
    tray: {
      supported: process.platform === "darwin" || process.platform === "win32",
      running: trayPid !== null,
      pid: trayPid ?? readTrayPid(),
    },
    script: { durationSec: config.script.durationSec },
  };
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Validate and apply a partial config patch from the web setup page.
 * Blank API keys mean "keep the existing key"; use clearApiKey to explicitly remove it.
 */
export function applySetupConfigPatch(
  current: EarfulConfig,
  patch: SetupConfigPatch,
): { config: EarfulConfig; changed: boolean; errors: string[] } {
  const next = JSON.parse(JSON.stringify(current)) as EarfulConfig;
  const errors: string[] = [];

  if (patch && typeof patch === "object") {
    const llm = patch.llm;
    if (llm && typeof llm === "object") {
      if (typeof llm.baseUrl === "string") {
        const v = llm.baseUrl.trim();
        if (!isHttpUrl(v)) errors.push("大模型 Base URL 必须是 http(s) 地址");
        else next.llm.baseUrl = v;
      }
      if (typeof llm.model === "string") {
        const v = llm.model.trim();
        if (!v) errors.push("大模型模型名不能为空");
        else next.llm.model = v;
      }
      if (llm.clearApiKey === true) next.llm.apiKey = "";
      else if (typeof llm.apiKey === "string" && llm.apiKey.trim()) next.llm.apiKey = llm.apiKey.trim();
      if (typeof llm.enabled === "boolean") next.llm.enabled = llm.enabled;
    }

    const tts = patch.tts;
    if (tts && typeof tts === "object") {
      if (typeof tts.provider === "string") {
        if (!(TTS_PROVIDERS as readonly string[]).includes(tts.provider)) {
          errors.push(`不支持的语音引擎：${tts.provider}`);
        } else {
          next.tts.provider = tts.provider as TtsProvider;
        }
      }
      if (typeof tts.voice === "string") {
        const v = tts.voice.trim();
        if (!v) errors.push("音色名不能为空");
        else next.tts.voice = v;
      }
      if (typeof tts.rate === "string") {
        const v = tts.rate.trim();
        if (!/^[+-]\d+%$/.test(v)) errors.push("语速格式应类似 -5% 或 +10%");
        else next.tts.rate = v;
      }
      if (typeof tts.pitch === "string") {
        const v = tts.pitch.trim();
        if (!/^[+-]\d+(Hz|st|%)$/.test(v)) errors.push("音调格式应类似 +0Hz 或 -2Hz");
        else next.tts.pitch = v;
      }
      if (typeof tts.baseUrl === "string") {
        const v = tts.baseUrl.trim();
        if (!isHttpUrl(v)) errors.push("TTS Base URL 必须是 http(s) 地址");
        else next.tts.baseUrl = v;
      }
      if (typeof tts.model === "string") {
        const v = tts.model.trim();
        if (!v) errors.push("TTS 模型名不能为空");
        else next.tts.model = v;
      }
      if (typeof tts.region === "string") {
        const v = tts.region.trim();
        if (v && !/^[a-z0-9-]+$/i.test(v)) errors.push("Azure 区域格式不正确（例如 eastasia）");
        else next.tts.region = v;
      }
      if (tts.clearApiKey === true) next.tts.apiKey = "";
      else if (typeof tts.apiKey === "string" && tts.apiKey.trim()) next.tts.apiKey = tts.apiKey.trim();
    }

    const clipboard = patch.clipboard;
    if (clipboard && typeof clipboard === "object") {
      if (typeof clipboard.watch === "boolean") next.clipboard.watch = clipboard.watch;
      if (typeof clipboard.minChars === "number" && Number.isFinite(clipboard.minChars)) {
        next.clipboard.minChars = Math.min(10000, Math.max(1, Math.round(clipboard.minChars)));
      }
    }

    const script = patch.script;
    if (script && typeof script === "object") {
      if (typeof script.durationSec === "number" && Number.isFinite(script.durationSec)) {
        next.script.durationSec = Math.min(300, Math.max(15, Math.round(script.durationSec)));
      }
    }
  }

  if (errors.length > 0) return { config: current, changed: false, errors };
  const changed = JSON.stringify(next) !== JSON.stringify(current);
  return { config: next, changed, errors: [] };
}
