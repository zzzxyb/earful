import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/core/config.ts";
import { loadHooksState } from "../src/integrations/hooks-state.ts";
import { isClaudeHookInstalled } from "../src/integrations/claude-hooks.ts";
import { isOurCodexCommand, readCodexNotify } from "../src/integrations/codex-notify.ts";
import { runSetup } from "../src/setup.ts";

const ENV_KEYS = [
  "EARFUL_HOME",
  "EARFUL_CLAUDE_SETTINGS",
  "EARFUL_CODEX_CONFIG",
  "EARFUL_LLM_API_KEY",
  "EARFUL_LLM_BASE_URL",
  "EARFUL_LLM_MODEL",
  "OPENAI_API_KEY",
  "DEEPSEEK_API_KEY",
  "DASHSCOPE_API_KEY",
];

let savedEnv: Record<string, string | undefined>;
let dir: string;
let claudePath: string;
let codexPath: string;

beforeEach(() => {
  savedEnv = {};
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  dir = mkdtempSync(join(tmpdir(), "earful-setup-"));
  process.env.EARFUL_HOME = join(dir, "home");
  claudePath = join(dir, "claude", "settings.json");
  codexPath = join(dir, "codex", "config.toml");
  process.env.EARFUL_CLAUDE_SETTINGS = claudePath;
  process.env.EARFUL_CODEX_CONFIG = codexPath;
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  rmSync(dir, { recursive: true, force: true });
});

describe("runSetup", () => {
  test("installs hooks and config, then uninstall restores everything", async () => {
    // Pre-existing user configuration.
    const { mkdirSync } = await import("node:fs");
    mkdirSync(join(dir, "claude"), { recursive: true });
    mkdirSync(join(dir, "codex"), { recursive: true });
    writeFileSync(
      claudePath,
      JSON.stringify(
        { theme: "auto", hooks: { Stop: [{ hooks: [{ type: "command", command: "echo keep-me" }] }] } },
        null,
        2,
      ),
    );
    writeFileSync(
      codexPath,
      'notify = ["/Applications/Sky.app/bin/client", "turn-ended"]\nmodel = "gpt-test"\n\n[plugins.x]\nenabled = true\n',
    );

    const originalLog = console.log;
    console.log = () => {};
    try {
      await runSetup({
        yes: true,
        agents: ["claude-code", "codex", "orca"],
        llmKey: "sk-test-key-12345678",
        llmBaseUrl: "https://llm.example.com/v1",
        llmModel: "teacher-model",
      });
    } finally {
      console.log = originalLog;
    }

    // Claude Code hook installed alongside the existing one.
    expect(isClaudeHookInstalled(claudePath)).toBe(true);
    const claudeSettings = JSON.parse(readFileSync(claudePath, "utf8")) as {
      theme: string;
      hooks: { Stop: Array<{ hooks: Array<{ command: string }> }> };
    };
    expect(claudeSettings.theme).toBe("auto");
    const stopCommands = claudeSettings.hooks.Stop.flatMap((g) => g.hooks.map((h) => h.command));
    expect(stopCommands).toContain("echo keep-me");
    expect(stopCommands.some((c) => c.includes("hook claude-code"))).toBe(true);

    // Codex notify replaced, previous notify remembered for forwarding.
    const codexToml = readFileSync(codexPath, "utf8");
    expect(isOurCodexCommand(readCodexNotify(codexToml))).toBe(true);
    expect(codexToml).toContain('model = "gpt-test"');
    expect(codexToml).toContain("[plugins.x]\nenabled = true");
    const state = loadHooksState();
    expect(state.codex?.previousNotify).toEqual(["/Applications/Sky.app/bin/client", "turn-ended"]);
    expect(state.claudeCode?.command).toContain("hook claude-code");

    const config = loadConfig();
    expect(config.llm.apiKey).toBe("sk-test-key-12345678");
    expect(config.llm.baseUrl).toBe("https://llm.example.com/v1");
    expect(config.llm.model).toBe("teacher-model");
    expect(config.adapters.claudeCode).toBe(true);
    expect(config.adapters.codex).toBe(true);
    expect(config.adapters.orca).toBe(true);

    // Re-running setup is idempotent.
    console.log = () => {};
    try {
      await runSetup({ yes: true, agents: ["claude-code", "codex", "orca"] });
      await runSetup({ uninstall: true });
    } finally {
      console.log = originalLog;
    }

    const restoredClaude = JSON.parse(readFileSync(claudePath, "utf8")) as {
      theme: string;
      hooks: { Stop: Array<{ hooks: Array<{ command: string }> }> };
    };
    expect(restoredClaude.theme).toBe("auto");
    expect(restoredClaude.hooks.Stop.flatMap((g) => g.hooks.map((h) => h.command))).toEqual(["echo keep-me"]);

    const restoredCodex = readFileSync(codexPath, "utf8");
    expect(readCodexNotify(restoredCodex)).toEqual(["/Applications/Sky.app/bin/client", "turn-ended"]);
    expect(restoredCodex).toContain('model = "gpt-test"');
    expect(restoredCodex).toContain("[plugins.x]\nenabled = true");

    expect(loadHooksState().claudeCode).toBeUndefined();
    expect(loadHooksState().codex).toBeUndefined();
    expect(loadConfig().adapters.orca).toBe(false);
  });

  test("dry-run does not touch files", async () => {
    const { mkdirSync } = await import("node:fs");
    mkdirSync(join(dir, "claude"), { recursive: true });
    mkdirSync(join(dir, "codex"), { recursive: true });
    writeFileSync(claudePath, '{"theme":"dark"}\n');
    writeFileSync(codexPath, 'model = "x"\n');
    const originalLog = console.log;
    console.log = () => {};
    try {
      await runSetup({ dryRun: true, agents: ["claude-code", "codex", "orca"] });
    } finally {
      console.log = originalLog;
    }
    expect(readFileSync(claudePath, "utf8")).toBe('{"theme":"dark"}\n');
    expect(readFileSync(codexPath, "utf8")).toBe('model = "x"\n');
  });
});
