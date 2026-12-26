import { spawn, type ChildProcess } from "node:child_process";
import { findBinary, runCaptureSync } from "./proc.ts";

export interface PlaybackResult {
  code: number | null;
  killed: boolean;
  error?: string;
}

export interface PlaybackHandle {
  done: Promise<PlaybackResult>;
  kill(): void;
}

export interface SpeakerInfo {
  audioBackend: string | null;
  systemTts: string | null;
}

export interface Speaker {
  info(): SpeakerInfo;
  playAudioFile(path: string): PlaybackHandle;
  speakDirect(text: string): PlaybackHandle;
}

interface AudioBackend {
  label: string;
  command: string;
  argsFor(file: string): string[];
}

function spawnHandle(command: string, args: string[]): PlaybackHandle {
  let killed = false;
  let child: ChildProcess;
  try {
    child = spawn(command, args, {
      stdio: ["ignore", "ignore", "ignore"],
      windowsHide: true,
    });
  } catch (err) {
    return {
      done: Promise.resolve({ code: null, killed: false, error: err instanceof Error ? err.message : String(err) }),
      kill() {},
    };
  }

  let killTimer: ReturnType<typeof setTimeout> | null = null;
  const done = new Promise<PlaybackResult>((resolve) => {
    let settled = false;
    const finish = (code: number | null, error?: string) => {
      if (settled) return;
      settled = true;
      if (killTimer) {
        clearTimeout(killTimer);
        killTimer = null;
      }
      resolve({ code, killed, error });
    };
    child.on("error", (err) => finish(null, err.message));
    child.on("close", (code) => finish(code));
  });

  const kill = () => {
    if (killed) return;
    killed = true;
    try {
      child.kill("SIGTERM");
    } catch {
      // ignore
    }
    killTimer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
    }, 700);
    killTimer.unref?.();
  };

  return { done, kill };
}

function probeBackends(
  candidates: Array<{ label: string; binary: string; argsFor(file: string): string[] }>,
): AudioBackend | null {
  for (const c of candidates) {
    const found = findBinary(c.binary);
    if (found) return { label: c.label, command: found, argsFor: c.argsFor };
  }
  return null;
}

function detectAudioBackend(): AudioBackend | null {
  if (process.platform === "darwin") {
    return probeBackends([
      { label: "afplay", binary: "afplay", argsFor: (f) => [f] },
      { label: "mpv", binary: "mpv", argsFor: (f) => ["--no-video", "--really-quiet", f] },
      { label: "ffplay", binary: "ffplay", argsFor: (f) => ["-nodisp", "-autoexit", "-loglevel", "quiet", f] },
    ]);
  }
  if (process.platform === "win32") {
    return probeBackends([
      { label: "ffplay", binary: "ffplay", argsFor: (f) => ["-nodisp", "-autoexit", "-loglevel", "quiet", f] },
      { label: "mpv", binary: "mpv", argsFor: (f) => ["--no-video", "--really-quiet", f] },
    ]);
  }
  return probeBackends([
    { label: "mpv", binary: "mpv", argsFor: (f) => ["--no-video", "--really-quiet", f] },
    { label: "ffplay", binary: "ffplay", argsFor: (f) => ["-nodisp", "-autoexit", "-loglevel", "quiet", f] },
    { label: "mpg123", binary: "mpg123", argsFor: (f) => ["-q", f] },
  ]);
}

let cachedSayVoice: string | null | undefined;

/** Find a Mandarin voice for macOS `say`, so the system fallback does not read Chinese with an English voice. */
function detectMacSayVoice(): string | null {
  if (cachedSayVoice !== undefined) return cachedSayVoice;
  cachedSayVoice = null;
  const res = runCaptureSync("say", ["-v", "?"], 3000);
  if (res.code !== 0) return cachedSayVoice;
  const voices: Array<{ name: string; locale: string }> = [];
  for (const line of res.stdout.split("\n")) {
    const m = line.match(/^(\S+)\s+([a-z]{2,3}_[A-Z]{2})\b/);
    if (m && m[2]!.startsWith("zh_")) voices.push({ name: m[1]!, locale: m[2]! });
  }
  const preferred = ["Tingting", "Meijia", "Sinji", "Lili", "Yu-shu", "Li-mu"];
  for (const name of preferred) {
    const hit = voices.find((v) => v.name === name);
    if (hit) return (cachedSayVoice = hit.name);
  }
  cachedSayVoice = voices[0]?.name ?? null;
  return cachedSayVoice;
}

/**
 * Build a PowerShell command for Windows SAPI speech.
 * The text is embedded as a UTF-8 Base64 string so console code page / stdin encoding
 * can never garble Chinese or other non-ASCII text.
 */
export function buildWindowsSapiScript(text: string): string {
  const base64 = Buffer.from(text, "utf8").toString("base64");
  return (
    "$t = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" +
    base64 +
    "')); " +
    "$s = New-Object -ComObject SAPI.SpVoice; " +
    "$s.Speak($t)"
  );
}

interface SystemTtsCommand {
  label: string;
  speak(text: string): PlaybackHandle;
}

function detectSystemTts(): SystemTtsCommand | null {
  if (process.platform === "darwin") {
    const say = findBinary("say");
    if (!say) return null;
    return {
      label: "say",
      speak(text: string) {
        const args: string[] = [];
        const voice = detectMacSayVoice();
        if (voice && /[\u3400-\u9fff]/.test(text)) args.push("-v", voice);
        args.push(text.startsWith("-") ? " " + text : text);
        return spawnHandle(say, args);
      },
    };
  }

  if (process.platform === "win32") {
    const ps = findBinary("powershell") || findBinary("powershell.exe") || "powershell";
    return {
      label: "SAPI",
      speak(text: string) {
        return spawnHandle(ps, ["-NoProfile", "-NonInteractive", "-Command", buildWindowsSapiScript(text)]);
      },
    };
  }

  const spd = findBinary("spd-say");
  if (spd) {
    return {
      label: "spd-say",
      speak(text: string) {
        return spawnHandle(spd, ["-w", text.startsWith("-") ? " " + text : text]);
      },
    };
  }
  const espeakNg = findBinary("espeak-ng");
  if (espeakNg) {
    return {
      label: "espeak-ng",
      speak(text: string) {
        return spawnHandle(espeakNg, ["-v", "cmn", text.startsWith("-") ? " " + text : text]);
      },
    };
  }
  const espeak = findBinary("espeak");
  if (espeak) {
    return {
      label: "espeak",
      speak(text: string) {
        return spawnHandle(espeak, ["-v", "zh", text.startsWith("-") ? " " + text : text]);
      },
    };
  }
  return null;
}

/** Default speaker: plays synthesized audio files through a system player, or speaks directly with system TTS. */
export class SystemSpeaker implements Speaker {
  private readonly audio: AudioBackend | null;
  private readonly systemTts: SystemTtsCommand | null;

  constructor() {
    this.audio = detectAudioBackend();
    this.systemTts = detectSystemTts();
  }

  info(): SpeakerInfo {
    return { audioBackend: this.audio?.label ?? null, systemTts: this.systemTts?.label ?? null };
  }

  playAudioFile(path: string): PlaybackHandle {
    if (!this.audio) {
      return { done: Promise.resolve({ code: null, killed: false, error: "没有可用的音频播放器" }), kill() {} };
    }
    return spawnHandle(this.audio.command, this.audio.argsFor(path));
  }

  speakDirect(text: string): PlaybackHandle {
    if (!this.systemTts) {
      return { done: Promise.resolve({ code: null, killed: false, error: "没有可用的系统语音" }), kill() {} };
    }
    return this.systemTts.speak(text);
  }
}
