import { describe, expect, test } from "bun:test";
import { buildWindowsSapiScript } from "../src/core/player.ts";

describe("buildWindowsSapiScript", () => {
  test("embeds text as Base64 so console encoding and shell quoting cannot corrupt it", () => {
    const text = "你好，'单引号' \"双引号\" $env:PATH; `rm` & 50% 测试 🎧";
    const script = buildWindowsSapiScript(text);
    expect(script).toContain("SAPI.SpVoice");
    const match = script.match(/FromBase64String\('([A-Za-z0-9+/=]+)'\)/);
    expect(match).not.toBeNull();
    const decoded = Buffer.from(match![1]!, "base64").toString("utf8");
    expect(decoded).toBe(text);
    // Only safe Base64 characters are interpolated inside the single-quoted literal.
    expect(match![1]!).toMatch(/^[A-Za-z0-9+/=]+$/);
  });
});
