import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installClaudeHook,
  isClaudeHookInstalled,
  uninstallClaudeHook,
  type ClaudeSettings,
} from "../src/integrations/claude-hooks.ts";
import {
  findTopLevelNotify,
  formatNotifyAssignment,
  isOurCodexCommand,
  parseTomlStringArray,
  readCodexNotify,
  restoreCodexNotify,
  setCodexNotify,
} from "../src/integrations/codex-notify.ts";

let dir: string;
let settingsPath: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "earful-hooks-"));
  settingsPath = join(dir, "settings.json");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("Claude Code hooks", () => {
  test("installs alongside existing settings and hooks, idempotently", () => {
    writeFileSync(
      settingsPath,
      JSON.stringify({
        theme: "auto",
        env: { FOO: "bar" },
        hooks: {
          Stop: [{ hooks: [{ type: "command", command: "echo existing" }] }],
          PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "echo pre" }] }],
        },
      }),
    );
    const command = '"/usr/local/bin/earful" hook claude-code';

    installClaudeHook({ settingsPath, command });
    installClaudeHook({ settingsPath, command });

    const settings = JSON.parse(readFileSync(settingsPath, "utf8")) as ClaudeSettings;
    expect(settings.theme).toBe("auto");
    expect((settings.env as Record<string, string>).FOO).toBe("bar");
    expect(settings.hooks?.PreToolUse?.length).toBe(1);
    const stopCommands = (settings.hooks?.Stop ?? []).flatMap((g) => (g.hooks ?? []).map((h) => h.command));
    expect(stopCommands.filter((c) => c === "echo existing").length).toBe(1);
    expect(stopCommands.filter((c) => c === command).length).toBe(1);
    expect(isClaudeHookInstalled(settingsPath)).toBe(true);
    expect(existsSync(settingsPath + ".earful.bak")).toBe(true);
  });

  test("uninstall removes only our hook and keeps everything else", () => {
    writeFileSync(
      settingsPath,
      JSON.stringify({
        hooks: {
          Stop: [
            { hooks: [{ type: "command", command: "echo existing" }] },
            { hooks: [{ type: "command", command: '"earful" hook claude-code' }] },
          ],
        },
      }),
    );
    const res = uninstallClaudeHook({ settingsPath });
    expect(res.changed).toBe(true);
    const settings = JSON.parse(readFileSync(settingsPath, "utf8")) as ClaudeSettings;
    expect(settings.hooks?.Stop?.length).toBe(1);
    expect(settings.hooks?.Stop?.[0]?.hooks?.[0]?.command).toBe("echo existing");
    expect(isClaudeHookInstalled(settingsPath)).toBe(false);
    expect(uninstallClaudeHook({ settingsPath }).changed).toBe(false);
  });

  test("uninstall cleans up empty hooks objects", () => {
    writeFileSync(settingsPath, JSON.stringify({ theme: "dark" }));
    installClaudeHook({ settingsPath, command: "earful hook claude-code" });
    uninstallClaudeHook({ settingsPath });
    expect(JSON.parse(readFileSync(settingsPath, "utf8"))).toEqual({ theme: "dark" });
  });

  test("refuses to clobber invalid JSON", () => {
    writeFileSync(settingsPath, "{ this is not json");
    expect(() => installClaudeHook({ settingsPath, command: "x" })).toThrow();
    expect(readFileSync(settingsPath, "utf8")).toBe("{ this is not json");
  });
});

describe("Codex notify TOML", () => {
  test("parses simple and multiline arrays with comments and single quotes", () => {
    expect(parseTomlStringArray(' ["a", "b\\"c"] ')).toEqual(["a", 'b"c']);
    expect(parseTomlStringArray("[\n  'single', # comment\n  \"double\",\n]")).toEqual(["single", "double"]);
    expect(parseTomlStringArray("[]")).toEqual([]);
    expect(() => parseTomlStringArray('["unterminated]')).toThrow();
  });

  test("finds top-level notify only, not table-scoped keys", () => {
    const toml = 'model = "x"\nnotify = ["a", "b"]\n\n[section]\nnotify = ["nested"]\n';
    const loc = findTopLevelNotify(toml);
    expect(loc).not.toBeNull();
    expect(parseTomlStringArray(loc!.valueText)).toEqual(["a", "b"]);
    expect(findTopLevelNotify('[section]\nnotify = ["nested"]\n')).toBeNull();
  });

  test("finds multiline notify arrays", () => {
    const toml = 'notify = [\n  "a",\n  "b",\n]\nmodel = "m"\n';
    const loc = findTopLevelNotify(toml)!;
    expect(parseTomlStringArray(loc.valueText)).toEqual(["a", "b"]);
  });

  test("replaces notify while leaving the rest of the file intact", () => {
    const toml = [
      'notify = ["/Applications/Sky.app/bin", "turn-ended"]',
      'model = "gpt"',
      "",
      "[plugins.x]",
      "enabled = true",
      "",
    ].join("\n");
    const res = setCodexNotify(toml, ["/bin/earful", "hook", "codex"]);
    expect(res.previousValue).toEqual(["/Applications/Sky.app/bin", "turn-ended"]);
    expect(res.changed).toBe(true);
    expect(readCodexNotify(res.toml)).toEqual(["/bin/earful", "hook", "codex"]);
    expect(res.toml).toContain('model = "gpt"');
    expect(res.toml).toContain("[plugins.x]\nenabled = true");
    expect(isOurCodexCommand(readCodexNotify(res.toml))).toBe(true);
  });

  test("inserts notify at the top when absent", () => {
    const toml = 'model = "gpt"\n\n[mcp]\ncommand = "x"\n';
    const res = setCodexNotify(toml, ["earful", "hook", "codex"]);
    expect(res.previousValue).toBeNull();
    expect(res.toml.startsWith(formatNotifyAssignment(["earful", "hook", "codex"]) + "\n")).toBe(true);
    expect(res.toml).toContain('model = "gpt"');
  });

  test("restores previous notify or removes ours", () => {
    const original = 'notify = ["/old/client", "turn-ended"]\nmodel = "gpt"\n';
    const installed = setCodexNotify(original, ["earful", "hook", "codex"]).toml;
    const restored = restoreCodexNotify(installed, ["/old/client", "turn-ended"]);
    expect(restored.changed).toBe(true);
    expect(readCodexNotify(restored.toml)).toEqual(["/old/client", "turn-ended"]);
    expect(restored.toml).toContain('model = "gpt"');

    const inserted = setCodexNotify('model = "gpt"\n', ["earful", "hook", "codex"]).toml;
    const removed = restoreCodexNotify(inserted, null);
    expect(removed.changed).toBe(true);
    expect(removed.toml).toBe('model = "gpt"\n');
  });

  test("does not touch notify if the user changed it after install", () => {
    const toml = 'notify = ["/something/else"]\n';
    const res = restoreCodexNotify(toml, ["/old"]);
    expect(res.changed).toBe(false);
    expect(res.toml).toBe(toml);
  });
});
