import { audioCacheDir, type EarfulConfig } from "./core/config.ts";
import { errorMessage } from "./core/log.ts";
import { SystemSpeaker } from "./core/player.ts";
import { EdgeTtsEngine } from "./core/tts.ts";

export interface VoicePreset {
  name: string;
  label: string;
  desc: string;
}

/** Curated Edge neural voices that work well for spoken explanations. */
export const VOICE_PRESETS: VoicePreset[] = [
  { name: "zh-CN-XiaoxiaoNeural", label: "晓晓", desc: "温柔女声，自然耐听（默认）" },
  { name: "zh-CN-XiaoyiNeural", label: "晓伊", desc: "活泼女声，偏年轻" },
  { name: "zh-CN-YunxiNeural", label: "云希", desc: "温暖男声，讲课/讲解感强" },
  { name: "zh-CN-YunyangNeural", label: "云扬", desc: "沉稳男声，新闻播报感" },
  { name: "zh-CN-YunjianNeural", label: "云健", desc: "磁性男声，解说感强" },
  { name: "zh-CN-YunxiaNeural", label: "云夏", desc: "清朗少年男声" },
  { name: "zh-CN-liaoning-XiaobeiNeural", label: "晓北", desc: "东北口音女声" },
  { name: "zh-CN-shaanxi-XiaoniNeural", label: "晓妮", desc: "陕西口音女声" },
  { name: "zh-TW-HsiaoChenNeural", label: "晓臻", desc: "台湾女声" },
  { name: "zh-TW-HsiaoYuNeural", label: "晓雨", desc: "台湾女声（另一种风格）" },
  { name: "zh-HK-HiuMaanNeural", label: "曉曼", desc: "粤语女声" },
  { name: "zh-HK-WanLungNeural", label: "雲龍", desc: "粤语男声" },
  { name: "en-US-AriaNeural", label: "Aria", desc: "English female" },
  { name: "en-US-GuyNeural", label: "Guy", desc: "English male" },
];

export function resolveVoicePreset(input: string): VoicePreset | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const index = Number(trimmed) - 1;
    return VOICE_PRESETS[index] ?? null;
  }
  const lower = trimmed.toLowerCase();
  return VOICE_PRESETS.find((p) => p.name.toLowerCase() === lower || p.label.toLowerCase() === lower) ?? null;
}

/**
 * Accept a preset index/label/name or any Edge voice short name
 * (e.g. zh-CN-XiaoxiaoNeural, en-US-EmmaMultilingualNeural). Returns null otherwise.
 */
export function resolveVoiceArg(input: string): string | null {
  const preset = resolveVoicePreset(input);
  if (preset) return preset.name;
  const trimmed = input.trim();
  if (/^[A-Za-z]{2,3}-[A-Za-z0-9-]+Neural$/.test(trimmed)) return trimmed;
  return null;
}

export function describeVoice(name: string): string {
  const preset = VOICE_PRESETS.find((p) => p.name === name);
  return preset ? `${preset.label} · ${preset.desc}` : name;
}

export interface PreviewResult {
  ok: boolean;
  message: string;
}

/** Synthesize and play a short sample with the given voice using the current rate/pitch. */
export async function previewVoice(
  config: EarfulConfig,
  voice: string,
  sampleText?: string,
): Promise<PreviewResult> {
  const preset = VOICE_PRESETS.find((p) => p.name === voice);
  const label = preset?.label ?? voice;
  const text =
    sampleText?.trim() || `你好，我是${label}。接下来我会用老师讲课的方式，把 AI 的长回答讲给你听。`;
  const edge = new EdgeTtsEngine(audioCacheDir());
  const speaker = new SystemSpeaker();
  try {
    const path = await edge.synthesizeToFile(text, {
      voice,
      rate: config.tts.rate,
      pitch: config.tts.pitch,
    });
    const info = speaker.info();
    if (!info.audioBackend) {
      return {
        ok: false,
        message: "没有找到可用的音频播放器，无法在无窗口模式下试听（安装 ffplay/mpv 后可用，或打开 earful hud 查看）。",
      };
    }
    const handle = speaker.playAudioFile(path);
    const result = await handle.done;
    if (result.error) return { ok: false, message: `试听播放失败：${result.error}` };
    return { ok: true, message: `试听完成：${label}（${voice}）` };
  } catch (err) {
    return {
      ok: false,
      message: `试听失败：${errorMessage(err)}。Edge TTS 需要联网；也可以试试系统语音：earful config set tts.provider system`,
    };
  } finally {
    edge.close();
  }
}
