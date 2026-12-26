import { describe, expect, test } from "bun:test";
import { describeVoice, resolveVoiceArg, resolveVoicePreset, VOICE_PRESETS } from "../src/voices.ts";

describe("voice presets", () => {
  test("presets have unique names and include the default voice", () => {
    const names = VOICE_PRESETS.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain("zh-CN-XiaoxiaoNeural");
    expect(names).toContain("zh-CN-YunxiNeural");
    for (const p of VOICE_PRESETS) {
      expect(p.name).toMatch(/^[A-Za-z]{2,3}-[A-Za-z0-9-]+Neural$/);
      expect(p.label.length).toBeGreaterThan(0);
      expect(p.desc.length).toBeGreaterThan(0);
    }
  });

  test("resolves by 1-based index, name, or label", () => {
    expect(resolveVoicePreset("3")?.name).toBe("zh-CN-YunxiNeural");
    expect(resolveVoicePreset("zh-CN-yunxiNeural")?.label).toBe("云希");
    expect(resolveVoicePreset("云希")?.name).toBe("zh-CN-YunxiNeural");
    expect(resolveVoicePreset("0")).toBeNull();
    expect(resolveVoicePreset("999")).toBeNull();
    expect(resolveVoicePreset("不存在的声音")).toBeNull();
  });
});

describe("resolveVoiceArg", () => {
  test("accepts preset aliases and Edge voice short names", () => {
    expect(resolveVoiceArg("1")).toBe("zh-CN-XiaoxiaoNeural");
    expect(resolveVoiceArg("云扬")).toBe("zh-CN-YunyangNeural");
    expect(resolveVoiceArg("zh-CN-YunxiNeural")).toBe("zh-CN-YunxiNeural");
    expect(resolveVoiceArg("en-US-EmmaMultilingualNeural")).toBe("en-US-EmmaMultilingualNeural");
  });

  test("rejects arbitrary text so it is not mistaken for a voice", () => {
    expect(resolveVoiceArg("这是一段试听文字")).toBeNull();
    expect(resolveVoiceArg("")).toBeNull();
    expect(resolveVoiceArg("zh-CN-Xiaoxiao")).toBeNull();
  });
});

describe("describeVoice", () => {
  test("describes known voices and falls back to the raw name", () => {
    expect(describeVoice("zh-CN-XiaoxiaoNeural")).toContain("晓晓");
    expect(describeVoice("xx-XX-CustomNeural")).toBe("xx-XX-CustomNeural");
  });
});
