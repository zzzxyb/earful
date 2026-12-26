# Earful 🎧

> Turn any AI agent's long answer into a spoken, teacher-style explanation.

Earful is a local-first open-source tool. When Claude Code, Codex, Orca — or any terminal / desktop / scripted agent — finishes answering, Earful rewrites the answer into a 45–90 second spoken explanation: first a quick verdict on whether it is worth reading plus the one-line conclusion, then what the answer is actually about, what techniques or ideas it uses and why, and finally whether to go back to the original text. Audio is synthesized sentence by sentence and starts playing immediately, with a synced subtitle HUD.

## Features

- **Teacher-style script**: verdict first, plain language, analogies, no reading code/URLs/tables aloud.
- **Works with any agent**:
  - Claude Code `Stop` hook (auto-installed, reads session JSONL)
  - Codex `notify` (auto-installed, preserves and forwards any existing `notify` command)
  - Orca sessions (daemon polls `orca agent list --json`; no Orca config changes)
  - Clipboard fallback: copy an answer, run `earful`
  - Pipe / file: `... | earful`, `earful -f answer.md -q "question"`
  - Local HTTP API with token auth
- **Streaming**: LLM deltas → sentence chunker → Edge neural TTS (msedge-tts, cached per sentence) → playback queue with prefetch.
- **Always has a fallback**: no LLM key → extractive "read the key points" script; Edge TTS unavailable → system TTS (`say` on macOS, SAPI on Windows, `spd-say`/`espeak-ng` on Linux); no audio player → system TTS.
- **Controls & HUD**: pause / resume / skip / stop / replay from CLI or the localhost HUD, synced sentence highlighting, and a paste box to dictate any text right from the HUD.
- **Any desktop app**: `earful tray` gives you a menu bar (macOS) / system tray (Windows) icon, a global hotkey (⌥⇧S on macOS, Ctrl+Alt+S on Windows) to explain whatever is on your clipboard, and an optional "explain on copy" clipboard watcher (`clipboard.watch`).
- **Voices you can pick**: `earful voices` lists 14 curated Edge neural voices (Xiaoxiao, Yunxi, Yunyang, ...), `earful voices try <n>` / `try-all` previews them, and `earful voices use <n>` switches instantly. Edge audio is synthesized at 24kHz 96kbps MP3 with a calmer `-5%` rate and optional `tts.pitch`.
- **Pluggable TTS**: `tts.provider` supports `auto` / `edge` / `system` / `openai` (any OpenAI-compatible `/audio/speech` API: `tts-1`, `tts-1-hd`, `gpt-4o-mini-tts`) / `azure` (Azure AI Speech, `tts.region`). Any online provider failure falls back to the OS voice.
- **Auto-start on login**: `earful autostart on|off|status` (macOS LaunchAgent, Windows Run registry key, Linux systemd user service).
- **Web setup wizard**: `earful setup` opens a local page with buttons for everything — no config files or commands needed.
- **Live config**: `earful config set` and `earful setup` notify the running daemon, which also reloads `config.json` automatically.
- **macOS, Windows and Linux**: TypeScript + Bun, compiled to a single binary.

## Install

Requires [Bun](https://bun.sh) 1.5+ to build from source:

```bash
git clone https://github.com/zzzxyb/earful.git && cd earful
bun install
bun run build            # current platform → dist/earful
bun run build:all        # cross-compile all platforms
sudo install -m 755 dist/earful-<os>-<arch> /usr/local/bin/earful
```

Pushing a `v*` tag triggers `.github/workflows/release.yml`, which tests, cross-compiles all five platform binaries and publishes a GitHub Release. One-line installers live in `scripts/install.sh` (macOS/Linux) and `scripts/install.ps1` (Windows) and default to `zzzxyb/earful` (override with `EARFUL_REPO`):

```bash
curl -fsSL https://raw.githubusercontent.com/zzzxyb/earful/main/scripts/install.sh | bash
# Windows: irm https://raw.githubusercontent.com/zzzxyb/earful/main/scripts/install.ps1 | iex
```

## Quick start

```bash
earful setup      # opens the web setup wizard (recommended): buttons for agents, model Key, voice, autostart
earful doctor     # check config, audio backends, hooks, tray and clipboard watcher
earful "这是一段测试回答。它会被讲成老师风格的口语讲解。"
earful            # no args: speak whatever is in the clipboard
earful hud        # subtitle & control panel, with a paste box
earful tray       # menu bar / system tray + global hotkey + clipboard watcher
earful autostart on  # start automatically at login
earful voices     # list / preview / switch voices (try-all, use <n>)
earful status | pause | resume | toggle-pause | skip | stop | replay | last
```

The one-line installer automatically runs `earful setup` on graphical desktops (set `EARFUL_NO_SETUP=1` to skip), which serves a local web setup wizard at `http://127.0.0.1:47821/setup`: toggle Claude Code / Codex / Orca hooks with buttons, pick an LLM preset and paste your own key (masked, stored locally), choose/preview a voice, flip autostart/tray/clipboard switches, and test-speak with one click. `earful setup --cli` keeps the old terminal flow; `earful setup --yes` / `--agents ...` remain for automation.

Configuration lives in `~/.earful/config.json` (0600) and is hot-reloaded by the daemon. Use `earful config show` / `earful config set <key> <value>`. Any OpenAI-compatible LLM works (`OPENAI_API_KEY`, `DEEPSEEK_API_KEY`, `DASHSCOPE_API_KEY` are auto-detected, or use Ollama). TTS defaults to Edge neural voices (`zh-CN-XiaoxiaoNeural`) with automatic fallback to the OS voice. Set `clipboard.watch true` for "explain on copy" (needs `earful tray` on Windows; the daemon polls on macOS/Linux).

See [README.md](./README.md) (Chinese) for full documentation, architecture and troubleshooting, and [docs/adapters.md](./docs/adapters.md) for the adapter & local API reference.

### Choosing a TTS engine

```bash
# Default: free Edge neural voices
earful config set tts.provider auto

# OpenAI-compatible /audio/speech (tts-1, tts-1-hd, gpt-4o-mini-tts)
earful config set tts.provider openai
earful config set tts.apiKey sk-...
earful config set tts.model gpt-4o-mini-tts
earful config set tts.voice coral

# Azure AI Speech
earful config set tts.provider azure
earful config set tts.apiKey <azure-key>
earful config set tts.region eastasia
earful config set tts.voice zh-CN-YunxiNeural
```

## Development

```bash
bun install
bun test
bunx tsc --noEmit
bun run build
```

## License

[MIT](./LICENSE)
