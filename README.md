# Earful 🎧

> 把任何 AI 的长回答，讲成老师上课。

Earful 是一个本地优先的开源工具：在 Claude Code、Codex、Orca，或者任何终端 / 桌面应用里，AI 一回答完，它就把这段回答改写成一段 **45–90 秒的老师风格口语讲解**，先告诉你「值不值得细看 + 一句话结论」，再讲清楚「这段在干嘛、用了什么技术或思路、为什么」，最后告诉你要不要回原文看。边生成边用神经网络语音播放，不耽误你干别的。

![Earful HUD 演示：粘贴回答 → 边讲边高亮 → 讲完保留最近记录](./docs/demo.gif)

> 演示 GIF 由真实运行中的 HUD 截图生成：在 HUD 里粘贴回答 / 填写原始问题 → 点击「讲给我听」→ 逐句高亮朗读 → 讲完进入最近记录。

## 为什么做这个

问 AI 得到的回答往往又长又密：读完很累，不读又不甘心，还不知道里面到底有没有干货。Earful 的思路是：

- **先判断，再讲解**：第一句话就告诉你这段回答值不值得精读、大概结论是什么
- **老师讲给学生**：把术语翻译成人话、多用类比，把「这段在干什么」讲明白，而不是逐字念原文
- **不打断你**：回答一结束自动开口，声音从你本机播出来；想细看时再回去看原文
- **任何 agent 都能接**：不只网页聊天，终端、桌面端、IDE、管道脚本都可以

一段真实运行生成的讲解（DeepSeek 改写 + Edge 神经网络语音）：

> 这段回答值得扫一眼，结论是 Redis 缓存失效主要有三个原因。它其实在讲缓存和数据库之间怎么配合才不出岔子，也就是过期时间、查不到的数据、以及两边数据不同步这三类问题。关键门道在于：过期时间要加随机数，别让一堆热点数据同一秒集体失效，那就像超市所有收银台同时关门……

## 支持范围

| 来源 | 接入方式 | 说明 |
| --- | --- | --- |
| **Claude Code** | `Stop` hook（自动写入 `~/.claude/settings.json`） | 读取会话 JSONL，精准取本轮「原始问题 + 最终回答」 |
| **Codex** | `notify`（自动写入 `~/.codex/config.toml`） | 保留你原有的 `notify`（如 Computer Use），事件会继续转交给它 |
| **Orca** | 守护进程轮询 `orca agent list --json` | 不改 Orca 配置，检测会话完成 → `orca agent read` 取问答 |
| **任意桌面端 / 终端** | 复制回答后按全局热键，或运行 `earful`（读剪贴板）；`earful tray` 常驻菜单栏 / 托盘 | 万能兜底；可开启「复制即讲」自动讲解剪贴板 |
| **脚本 / 管道** | `... \| earful`、`earful -f answer.md -q "问题"` | 任何能执行命令的 agent 都能接 |
| **本地 HTTP API** | `POST /api/utterance`（仅 127.0.0.1 + token） | 见 [docs/adapters.md](./docs/adapters.md) |

支持 **macOS / Windows / Linux**。

## 安装

### 方式一：从源码构建（当前推荐）

需要 [Bun](https://bun.sh) 1.5+：

```bash
git clone https://github.com/zzzxyb/earful.git && cd earful
bun install

# 只构建当前平台的单文件可执行程序（约 130MB，自带 Bun 运行时）
bun run build            # → dist/earful

# 或者交叉编译全部平台
bun run build:all        # → dist/earful-{darwin,linux,win...}

# 把二进制放进 PATH（macOS 示例，按平台替换文件名）
sudo install -m 755 dist/earful-darwin-arm64 /usr/local/bin/earful
```

也可以不编译直接运行：`bun src/cli.ts --help`（下面示例里的 `earful` 都可以替换成 `bun src/cli.ts`）。

### 方式二：一行安装脚本（GitHub Release 可用后）

仓库已配置 `.github/workflows/release.yml`：推送一个 `v*` 标签（例如 `git tag v0.2.0 && git push origin v0.2.0`）会自动测试、交叉编译 5 个平台的单文件二进制并创建 GitHub Release。安装脚本默认指向 `zzzxyb/earful`（fork 可改 `EARFUL_REPO`）：

```bash
# macOS / Linux
curl -fsSL https://raw.githubusercontent.com/zzzxyb/earful/main/scripts/install.sh | bash

# Windows (PowerShell)
irm https://raw.githubusercontent.com/zzzxyb/earful/main/scripts/install.ps1 | iex
```

**一条命令部署**：安装脚本在有图形界面的环境下装好后会自动运行 `earful setup`，直接在浏览器打开**网页设置向导** —— 之后接入哪些 agent、填模型 Key、选语音、开自启全在页面上点按钮完成，不需要理解任何命令或配置文件。想跳过自动打开可设置 `EARFUL_NO_SETUP=1`；已经装好后随时运行 `earful setup` 都能再次打开这个页面。

## 快速开始

```bash
earful setup      # 打开网页设置向导（推荐）：点几下完成全部配置
earful doctor     # 检查环境、音频后端、hook、托盘与剪贴板监听状态

# 立刻试一下
earful "把这段回答讲给我听：这是一段测试内容。"
# 或者复制一段 AI 回答，然后：
earful

earful hud        # 打开同步字幕 + 控制面板（localhost；也可以直接在页面里粘贴回答）
earful tray       # 菜单栏（macOS）/ 托盘（Windows）常驻 + 全局热键 + 剪贴板监听
earful autostart on   # 登录后自动启动（重启电脑也不会再静默失效）
```

### 网页设置向导

`earful setup` 会在本机 `http://127.0.0.1:47821/setup` 打开一个设置页面（菜单栏 🎧 菜单里的「打开设置…」、HUD 右上角的「设置」也都能进入），所有配置都在页面上用按钮完成、即时生效，不需要碰命令行或配置文件：

1. **接入你的 Agent**：Claude Code、Codex、Orca 各自显示「已接入 / 未接入」状态，点「接入 / 断开」即可；Claude Code / Codex 会自动写 hook 并保留备份（`.earful.bak`），随时可一键还原。
2. **大模型**：点 DeepSeek / OpenAI / 通义千问 / Ollama 预设自动填好 Base URL 和模型，粘贴自己的 API Key 后「保存」；支持「测试连接」「清除 Key」，页面上只显示脱敏后的 `sk-••••xxxx`。
3. **语音**：选引擎（Edge / 系统 / OpenAI TTS / Azure）、挑音色、调语速和音调；点「🔈 试听当前音色」直接在浏览器里播放试听；OpenAI / Azure 的 Key、Base URL、模型、区域都在页面上填。
4. **启动与便利功能**：登录自启、菜单栏/托盘助手、自动讲解复制的回答，各一个开关按钮。
5. **试一下**：点「🔊 说一句试试」用当前全部配置讲一句话，确认大模型和语音都正常；然后打开字幕面板或直接回去正常用。

`earful setup --cli` 保留旧版终端交互式配置，`earful setup --yes` / `--agents ...` 用于脚本自动化，`earful setup --no-open` 只打印设置页地址不打开浏览器。

`setup` 做完之后你什么都不用管：在 Claude Code / Codex / Orca 里正常提问，回答完几秒内耳机里就会开讲；其他桌面应用复制回答后按 ⌥⇧S（macOS）/ Ctrl+Alt+S（Windows）或在托盘菜单点「讲解剪贴板」。

## 配置

配置保存在 `~/.earful/config.json`（权限 600），可用 `earful config` 读写：

```bash
earful config show                 # 查看（API Key 会脱敏）
earful config set tts.provider system
earful config set script.durationSec 90
earful config set adapters.orca false
```

- 修改配置**即时生效**：`earful config set` 和 `earful setup` 会立即通知运行中的守护进程；守护进程在下一次讲解 / 状态查询时也会自动检查 `config.json` 是否变化并重载（LLM、TTS、脚本、缓存、去重、Orca 监听、剪贴板监听都会随之更新）。
- 唯一例外是 `daemon.port`：需要 `earful daemon stop` 后让守护进程按新端口重启。

### 大模型（把回答改写成讲课稿）

任何 **OpenAI 兼容** 的 `/chat/completions` 接口都可以。常用组合：

| 服务 | `llm.baseUrl` | `llm.model` | 环境变量（自动识别） |
| --- | --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` | `OPENAI_API_KEY` |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` | `DEEPSEEK_API_KEY` |
| 通义千问（兼容模式） | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` | `DASHSCOPE_API_KEY` |
| Ollama（本地） | `http://127.0.0.1:11434/v1` | `qwen2.5:7b` | 任意非空 `llm.apiKey`（如 `ollama`） |

```bash
earful config set llm.baseUrl https://api.deepseek.com/v1
earful config set llm.model deepseek-chat
earful config set llm.apiKey sk-xxxx
```

- 环境变量优先级：配置里的 `llm.apiKey` / `EARFUL_LLM_API_KEY` → `OPENAI_API_KEY` → `DEEPSEEK_API_KEY` → `DASHSCOPE_API_KEY`。
- **不配大模型也能用**：`llm.enabled=false` 或没有任何 Key 时，会走兜底模式——清理 Markdown / 代码块后直接朗读要点（`earful doctor` 会提示）。
- 讲课稿缓存 7 天（`cache.scriptTtlDays`），同一回答不会重复花钱。

### 语音

| 配置 | 默认 | 说明 |
| --- | --- | --- |
| `tts.provider` | `auto` | `auto` = Edge 神经网络语音（失败自动退回系统语音）；`edge` = 只用 Edge；`system` = 只用本机系统语音（离线）；`openai` = OpenAI 兼容 `/audio/speech` 接口；`azure` = Azure 官方语音服务 |
| `tts.voice` | `zh-CN-XiaoxiaoNeural` | 音色；Edge/Azure 内置 14 个精选预设，见下方 `earful voices`；OpenAI 用 `alloy`、`coral`、`nova`、`sage`、`shimmer` 等 |
| `tts.rate` | `-5%` | 语速（比默认略慢一点，讲课更从容），如 `-8%`、`+0%`、`+10%` |
| `tts.pitch` | `+0Hz` | 音调，如 `-2Hz` 更低沉、`+2Hz` 更明亮，也支持 `st`（半音）/ `%`（Edge / Azure 生效） |
| `tts.apiKey` | 空 | `openai` / `azure` 使用的 TTS Key（不回退复用 `llm.apiKey`；`openai` 也可用 `OPENAI_API_KEY` 或 `EARFUL_TTS_API_KEY`，`azure` 可用 `AZURE_SPEECH_KEY`） |
| `tts.baseUrl` | `https://api.openai.com/v1` | `openai` provider 的接口地址（可接任何兼容 `/audio/speech` 的服务） |
| `tts.model` | `gpt-4o-mini-tts` | `openai` provider 的模型：`gpt-4o-mini-tts` / `tts-1` / `tts-1-hd` |
| `tts.region` | 空 | `azure` provider 的区域，如 `eastasia`、`southeastasia`、`westus`（也可用 `AZURE_SPEECH_REGION`） |

- **在线语音**：Edge TTS（微软神经语音，免费、需联网，非官方接口，已内置无须安装），使用 **24kHz 96kbps MP3**（比 48kbps 明显更清晰）。音频按句缓存到 `~/.earful/cache/audio/`。
- **音频播放**：macOS 用系统自带 `afplay`；Linux 需要 `mpv` / `ffplay` / `mpg123` 之一；Windows 需要 `ffplay` 或 `mpv`（如 `winget install Gyan.FFmpeg`）。
- **系统语音兜底**：macOS `say`（自动选中文语音）、Windows SAPI（PowerShell）、Linux `spd-say` / `espeak-ng` / `espeak`。如果 Windows 上没装 `ffplay`/`mpv`，会自动使用 SAPI 朗读。
- 完全离线方案：`llm` 用 Ollama + `tts.provider=system`。

#### 挑选音色

```bash
earful voices                    # 列出精选音色（★ 标出当前音色）
earful voices try 3              # 试听 3 号音色（不改配置）；后面也可以接自定义文本
earful voices try-all            # 依次试听全部精选音色，挑一个顺耳的
earful voices use 3              # 设为默认音色（即时生效）
earful voices use zh-CN-YunxiNeural
earful config set tts.rate -8%   # 语速再调一点
earful config set tts.pitch -2Hz # 音调再调一点
```

精选音色：晓晓（温柔女声，默认）、晓伊（活泼女声）、云希（温暖男声，讲课感强）、云扬（沉稳男声）、云健（磁性男声）、云夏（少年男声）、晓北（东北口音）、晓妮（陕西口音）、晓臻 / 晓雨（台湾女声）、曉曼 / 雲龍（粤语）、Aria / Guy（英语）。任何 Edge voice 短名（`xx-XX-XxxNeural`）都可以直接 `earful voices use <名称>`，`earful setup` 也会让你从列表里选。

#### 可插拔 TTS 引擎

默认 Edge TTS 免费好用，但它是非官方接口、音色上限也有限。`tts.provider` 已经插件化（`AudioTtsProvider` 接口 + `TtsService` 注册/切换，见 `src/core/tts.ts`），内置 5 种后端：

```bash
# OpenAI TTS（tts-1 / tts-1-hd / gpt-4o-mini-tts）
earful config set tts.provider openai
earful config set tts.apiKey sk-xxxx
earful config set tts.model gpt-4o-mini-tts
earful config set tts.voice coral

# Azure 官方语音服务（与 Edge 同款音色，走稳定的官方 REST 接口）
earful config set tts.provider azure
earful config set tts.apiKey <azure-speech-key>
earful config set tts.region eastasia
earful config set tts.voice zh-CN-YunxiNeural

# 回到默认的免费 Edge 语音
earful config set tts.provider auto
```

- 所有 provider 修改即时生效；切换后可以 `earful voices try` 试听、`earful doctor` 确认当前引擎。
- 任何在线 TTS 失败都会自动退回系统语音并继续讲解，不会静音。
- `openai` 若仍配置着 Edge 音色名会自动改用 `alloy`；`tts.rate` 对 `tts-1` / `tts-1-hd` 会换算成 `speed`，`gpt-4o-mini-tts` 会附带“老师讲课”风格的 instructions。
- 想接别的 TTS（ElevenLabs、火山、本地 CosyVoice 等）：实现 `AudioTtsProvider` 三个方法并在 `createAudioTtsProvider` 注册即可，欢迎 PR。

### 其他配置项

| 配置项 | 默认 | 说明 |
| --- | --- | --- |
| `script.durationSec` | `60` | 讲解稿目标时长（15–300 秒） |
| `script.maxAnswerChars` | `12000` | 送给大模型的回答最大字符数 |
| `daemon.port` | `47821` | 本机守护进程端口（只监听 127.0.0.1） |
| `playback.dedupeWindowSec` | `90` | 同一回答去重窗口（防止 Claude hook 与 Orca 监听重复触发） |
| `adapters.orca` | `true` | 是否监听 Orca 会话完成事件 |
| `adapters.orcaPollMs` | `1500` | Orca 轮询间隔 |
| `clipboard.watch` | `false` | 开启「复制即讲」：剪贴板出现新长文本时自动讲解（macOS/Linux 由 daemon 轮询，Windows 由托盘助手负责） |
| `clipboard.minChars` | `120` | 剪贴板文本超过多少字符才触发自动讲解（避免复制短词、URL 时误触发） |
| `clipboard.pollMs` | `700` | 剪贴板轮询间隔（毫秒） |
| `cache.enabled` | `true` | 讲课稿缓存开关 |
| `cache.scriptTtlDays` | `7` | 讲课稿缓存天数 |

## Agent 接入说明

`earful setup` 会自动完成下面三件事，所有修改都有备份、可一键还原（`earful uninstall-hooks`）。

### Claude Code

在 `~/.claude/settings.json` 的 `hooks.Stop` 里追加一条（不影响你已有的 hook）：

```json
{
  "hooks": {
    "Stop": [
      { "hooks": [{ "type": "command", "command": "/path/to/earful hook claude-code", "timeout": 60 }] }
    ]
  }
}
```

- Claude Code 会在每轮回答结束后通过 stdin 把 `{ session_id, transcript_path, ... }` 传给 hook。
- Earful 解析 `transcript_path` 指向的 JSONL：取最后一条真实用户提问，以及之后的全部助手文本（自动忽略 `tool_result`、`system-reminder`、slash 命令、子代理记录）。
- hook 只负责把任务丢给后台守护进程，立刻退出（不会拖慢 Claude Code）；失败只会写日志，不会影响 agent。
- 首次修改前会备份为 `settings.json.earful.bak`。移动了 `earful` 二进制位置后重新运行 `earful setup` 即可。

### Codex

在 `~/.codex/config.toml` 顶层写入：

```toml
notify = ["/path/to/earful", "hook", "codex"]
```

- Codex 会在 `agent-turn-complete` 时把 JSON（含 `thread-id`、`input-messages`、`last-assistant-message`）作为最后一个参数传给 `notify`。
- **不会破坏你已有的 `notify`**（例如 Codex Computer Use）：原来的命令会被记在 `~/.earful/hooks.json`，Earful 处理完后会把原始事件继续转交给它；`uninstall-hooks` 会原样恢复。
- 只修改 `notify` 这一行，`config.toml` 其余内容逐字节保留；首次修改前备份为 `config.toml.earful.bak`。

### Orca

Orca 不需要改任何配置：

- 守护进程每 1.5 秒执行一次 `orca agent list --json`，发现某个会话刚刚 `done`，就调用 `orca agent read orca_session_id:<id> --limit 12 --json` 取最近的消息，提取「最后一条用户消息 + 最后一条助手回复」。
- 启动时已经完成的历史会话只做基线记录，不会突然开口；读取失败会自动重试。
- 找不到 `orca` 命令时，可设置环境变量 `EARFUL_ORCA_BIN=/path/to/orca`，或用 `earful config set adapters.orca false` 关闭。
- 如果同一个回答同时被 Claude Code hook 和 Orca 监听捕获，按回答内容哈希去重，只会讲一遍。

### 任何其他应用 / agent

- **桌面端 / 终端 / 网页**：复制 AI 的回答 → 按全局热键（或运行 `earful`，不带参数读剪贴板）。
- **脚本 / 管道**：`some-agent ... | earful`，或 `earful -f answer.md -q "原始问题"`。
- 详见下一节「菜单栏 / 托盘、全局热键与剪贴板监听」。

## 播放控制与字幕

```bash
earful status            # 当前状态、进度、讲解稿预览、最近记录
earful pause             # 暂停（当前句会在继续后重播）
earful resume            # 继续
earful toggle-pause      # 在暂停 / 继续之间切换（托盘菜单用）
earful skip              # 跳过当前句
earful stop              # 停止本次讲解
earful replay / last     # 再听一遍上一段（命中缓存，几乎立刻开始）
earful hud               # 打开 localhost 字幕与控制面板（空格键暂停/继续）
```

- **HUD 自带粘贴框**：在页面顶部粘贴一段 AI 回答（可填原始问题），点「讲给我听」或按 Ctrl/⌘ + Enter 就能直接开始讲解 —— 不用回到终端。
- 新回答进来时默认打断旧回答（`playback.interrupt`）。
- 同一回答 90 秒内重复触发会自动跳过；手动执行时加 `--force` 可强制重讲，`--no-cache` 可忽略缓存重新生成。
- 历史记录保留最近 30 条（`~/.earful/history.json`），重启守护进程后 `earful last` 仍可用。

## 菜单栏 / 托盘、全局热键与剪贴板监听

```bash
earful tray              # 启动菜单栏（macOS）/ 托盘（Windows）助手，并确保守护进程在运行
earful tray status       # 查看助手是否运行
earful tray stop         # 退出助手
```

启动后会出现一个 🎧 图标，菜单里包含：讲解剪贴板、暂停/继续、下一句、停止、再听一遍、打开字幕面板、**打开设置…**、**自动讲解复制的回答**（勾选切换 `clipboard.watch`）、退出。

| 平台 | 全局热键（讲解剪贴板） | 实现方式 |
| --- | --- | --- |
| macOS | `⌥⇧S`（Option + Shift + S） | 内置 Swift 源码，首次运行用 `swiftc` 编译到 `~/.earful/bin/` 并缓存（需要 Xcode Command Line Tools；图标为系统 SF Symbol，不依赖第三方库） |
| Windows | `Ctrl+Alt+S` | 自动生成 PowerShell WinForms 托盘脚本（`~/.earful/bin/earful-tray.ps1`），`NotifyIcon` + `RegisterHotKey`，无额外依赖 |
| Linux | 自行绑定系统快捷键到 `earful --force --source clipboard` | Linux 没有统一的托盘/热键标准；`clipboard.watch` 仍由守护进程支持 |

Hotkey 行为等同于 `earful --force --source clipboard`：立刻读取当前剪贴板并讲解（重复按会命中讲课稿和音频缓存，几乎立刻开口）。

### 复制即讲（剪贴板监听）

```bash
earful config set clipboard.watch true     # 开启后即时生效
earful config set clipboard.minChars 120   # 至少多少字才触发
```

- 开启后，复制一段够长的文本（比如 AI 的回答）就会自动讲解，来源标记为 `clipboard`。
- 启动监听时剪贴板里已有的内容只作为基线，不会突然开口；同一段内容不会重复触发（同一回答 90 秒内也会去重）。
- macOS / Linux 由守护进程轮询 `pbpaste` / `wl-paste` / `xclip`；Windows 由托盘助手内部轮询（避免反复启动 PowerShell），所以 Windows 上开启复制即讲需要 `earful tray` 在运行。
- 开关也可以在托盘菜单里点「自动讲解复制的回答」。

### 开机自启

```bash
earful autostart on      # 登录后自动启动（立即写入并加载）
earful autostart status  # 查看是否已开启及配置文件位置
earful autostart off     # 关闭登录自启（不影响当前正在运行的进程）
```

| 平台 | 写入位置 | 登录后运行 |
| --- | --- | --- |
| macOS | `~/Library/LaunchAgents/com.earful.tray.plist`（`RunAtLoad`，日志 `~/.earful/autostart.log`） | `earful tray`（守护进程 + 菜单栏助手） |
| Windows | 注册表 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 的 `Earful` 值 | `earful tray` |
| Linux | `~/.config/systemd/user/earful-daemon.service`（没有 systemd 用户会话时退回 `~/.config/autostart/earful.desktop`） | `earful daemon`（Linux 没有托盘助手） |

## 架构

```
任意 agent / 桌面应用
  ├─ Claude Code Stop hook ───────┐
  ├─ Codex notify ────────────────┤
  ├─ Orca 轮询 (daemon 内) ───────┤  统一成 Utterance { question?, answer, source, sessionId? }
  ├─ 剪贴板监听 / 剪贴板 / 管道 / 文件 ┤
  ├─ HUD 粘贴框 / 本地 HTTP API ──┘
  │
  │  ▲ 菜单栏 / 托盘助手（earful tray）：全局热键 ⌥⇧S / Ctrl+Alt+S、菜单控制、Windows 剪贴板监听
  │
  ▼ 127.0.0.1 + token
        speakd = EarfulDaemon（本地守护进程，纯 TypeScript）
          配置热加载（config.json 变化自动重载）
          归一化（去 ANSI / 系统标签）
          → RewriteEngine（OpenAI 兼容流式 LLM，或离线抽取式兜底）
          → StreamingSentenceChunker（流式分句）
          → TTS：可插拔 provider（Edge / 系统 / OpenAI / Azure，按句缓存）
          → 播放队列（下一句在播放当前句时已合成）
          → 缓存（讲课稿 + 音频）· 去重 · 历史 · SSE 事件
                    │ 流式事件
                    ▼
        输出层
          ├─ 无窗口：afplay / mpv / ffplay / mpg123 / say / SAPI / spd-say
          └─ HUD：粘贴框 + 本地同步字幕 + 暂停 / 下一句 / 停止 / 重听
```

设计要点：

- **核心不认识任何具体 agent**：所有适配器只负责产出一个 `Utterance`，核心管线是纯 TypeScript、可单测的。
- **三段解耦**：LLM 流 → 分句 → TTS → 播放之间用异步队列衔接，第一句生成完就开始合成，播放当前句时后台已经在合成下一句。
- **永远有退路**：LLM 失败 → 抽取式兜底朗读；Edge TTS 失败 → 系统语音；没有音频播放器 → 系统语音。
- **本地优先 & 隐私**：守护进程只监听 `127.0.0.1`，所有 `/api/*` 都需要 `~/.earful/token`；回答内容只会发送给你配置的大模型和 Edge TTS（用 Ollama + `tts.provider=system` 时可完全本地）。

目录结构：

```
src/
  cli.ts                 命令行入口（speak / hook / setup / config / doctor / ...）
  daemon.ts              本地守护进程：HTTP + SSE + 会话编排 + 缓存/历史/去重
  client.ts              CLI → daemon 的客户端（自动拉起 daemon、hook 命令生成）
  setup.ts               终端交互式配置（earful setup --cli）+ 脚本自动化入口
  setup-service.ts       网页设置向导的状态汇总与配置校验
  agent-actions.ts      Claude Code / Codex / Orca 的一键接入与断开
  autostart.ts           登录自启（LaunchAgent / 注册表 Run / systemd 用户服务 / XDG autostart）
  core/
    pipeline.ts          SessionRunner：LLM → 分句 → TTS → 播放 的流式管线与控制
    llm.ts               OpenAI 兼容 SSE 流式客户端
    tts.ts               可插拔 TTS：Edge / OpenAI / Azure provider + TtsService + 音频缓存
    player.ts            跨平台播放器 / 系统语音（afplay、mpv、ffplay、say、SAPI、spd-say）
    chunker.ts           流式分句
    prompt.ts            老师风格讲课稿提示词（带 PROMPT_VERSION 用于缓存失效）
    text.ts              ANSI/Markdown 清理、可朗读化、抽取式兜底
    cache.ts             讲课稿缓存
    config.ts            配置、环境变量解析、路径、token
    clipboard.ts / proc.ts / queue.ts / log.ts
  adapters/
    claude-code.ts       Claude Code Stop hook + transcript JSONL 解析
    codex.ts             Codex notify 解析
    orca.ts              Orca agent list/read 解析
  integrations/
    claude-hooks.ts      ~/.claude/settings.json 的安全读写
    codex-notify.ts      ~/.codex/config.toml 顶层 notify 的安全读写与恢复
    orca-watch.ts        Orca CLI 客户端 + 轮询监听
    clipboard-watch.ts   剪贴板轮询监听（复制即讲）
    hooks-state.ts       hook 安装状态记录（用于无损卸载 / Codex notify 转发）
  tray/
    index.ts             启动/停止菜单栏、托盘助手（编译/生成平台脚本、pid 管理）
    earful-tray.swift    macOS 菜单栏助手（AppKit + Carbon 全局热键）
    earful-tray.ps1      Windows 托盘助手（WinForms NotifyIcon + RegisterHotKey）
  voices.ts              精选音色预设、音色参数解析与试听
  hud/assets.ts          内联 HUD 页面（无构建步骤、无外部资源）
  hud/setup-assets.ts    内联网页设置向导页面（/setup，无构建步骤）
tests/                   102 个测试（bun test；Linux 专属用例在 macOS 上跳过）
scripts/                 交叉编译与安装脚本
docs/demo.gif            HUD 演示（由真实截图生成）
docs/adapters.md         适配器开发指南与本地 API 参考
```

## 开发

```bash
bun install
bun test                 # 102 个测试：解析器、分句、管线控制、HTTP API、hook 安装/恢复、剪贴板监听、配置热加载、音色预设、TTS provider、开机自启、网页设置 API...
bunx tsc --noEmit        # 类型检查
bun run build            # 构建当前平台二进制
bun run build:all        # 交叉编译所有平台
bun src/cli.ts doctor    # 用源码直接运行
```

调试小技巧：用 `EARFUL_HOME=/tmp/earful-dev` 隔离配置和缓存，用 `EARFUL_PORT=47899` 换端口，用 `earful config set tts.provider system` 避免联网合成。

想新增一个 agent 适配器？见 [docs/adapters.md](./docs/adapters.md)，通常只需要：写一个把事件转成 `Utterance` 的解析函数 + 一个 hook 命令（或轮询器）+ 几个测试。

## 常见问题

**`earful doctor` 显示没有音频播放器？**
- macOS 自带 `afplay`，正常不会缺。
- Linux 安装 `mpv`、`ffmpeg`（`ffplay`）或 `mpg123` 任意一个即可；不装也能用 `spd-say` / `espeak-ng` 系统语音。
- Windows 安装 `ffmpeg`（`winget install Gyan.FFmpeg`）或 `mpv` 才能播放 Edge 的音频；否则自动退回 SAPI 系统语音。

**Edge 语音没声音？**
查看日志 `~/.earful/earful.log` 和 `earful doctor`。Edge TTS 依赖微软的在线接口，网络不通或接口变动时会自动退回系统语音，并继续完成讲解。也可以 `earful config set tts.provider system` 固定用离线语音。

**Claude Code / Codex 回答完没反应？**
- 先跑 `earful doctor` 看 hook 是否显示「已安装 ✓」。
- 确认 `earful` 二进制还在原路径（移动后要重新 `earful setup`）。
- Claude Code 里可用 `/hooks` 检查 Stop hook；Codex 需要支持 `notify` 的版本。
- 看 `~/.earful/earful.log` 里有没有 `hook ... failed`。
- `~/.claude/settings.json` 或 `~/.codex/config.toml` 格式异常时 `setup` 会拒绝修改并提示，修复后重跑即可。

**Orca 没反应？**
终端里执行 `orca agent list --json` 确认 Orca CLI 可用；没有的话设置 `EARFUL_ORCA_BIN`。守护进程启动之后才完成的会话才会触发（启动时已完成的会话只做基线，不会重播旧内容）。如果正在说话时有新回答，旧回答会被打断。

**同一段回答被跳过了？**
90 秒内相同内容默认去重（`playback.dedupeWindowSec`），手动触发时加 `--force` 即可强制重讲。

**`earful tray` 在 macOS 上提示找不到 swiftc？**
需要 Xcode Command Line Tools：`xcode-select --install` 后重试。首次启动会用 `swiftc` 编译内置的菜单栏助手（几秒钟），之后二进制缓存在 `~/.earful/bin/`，后续启动是瞬时的。不想装也可以临时用快捷指令 / Raycast 把任意快捷键绑定到命令 `earful --force --source clipboard`。

**全局热键没反应？**
热键是 macOS `⌥⇧S`、Windows `Ctrl+Alt+S`，可能与其他应用冲突；托盘菜单里的「讲解剪贴板」始终可用。`earful tray status` 可以确认助手在运行，`earful tray stop` 退出。

**复制了文本但没有自动讲？**
1. 确认 `clipboard.watch` 已开启（`earful doctor` 看「剪贴板监听」和助手状态）；
2. 文本需要 ≥ `clipboard.minChars`（默认 120 字），短文本不会触发；
3. 同一段内容不会重复讲；启动监听前剪贴板里已有的内容只作为基线；
4. Windows 上需要 `earful tray` 在运行（剪贴板监听由托盘助手负责）。

**改了配置但没生效？**
现在 `config set` / `setup` 会立即通知运行中的守护进程，守护进程每次处理新讲解前也会自动检查配置文件变化；只有 `daemon.port` 需要 `earful daemon stop` 后重启。

**电脑重启后没声音了？**
守护进程和菜单栏助手不会自己启动，运行 `earful autostart on` 开启登录自启即可（macOS 写入 LaunchAgent，Windows 写入注册表 Run，Linux 用 systemd 用户服务）；也可以随时手动 `earful tray`。

**觉得 Edge 声音还是不够好？**
先 `earful voices try-all` 挑一个顺耳的音色并调 `tts.rate` / `tts.pitch`；仍不满意可切换 `tts.provider` 到 `openai`（OpenAI 兼容 TTS）或 `azure`（Azure 官方语音），配置方式见上文「可插拔 TTS 引擎」。

**隐私**
- 回答文本只会发给你配置的大模型服务和 TTS 服务（Edge / OpenAI / Azure 等你选择的 provider）；`llm` 用 Ollama + `tts.provider=system` 时全部在本机完成。
- 本地 HTTP/SSE 接口只绑定 `127.0.0.1`，需要 `~/.earful/token` 才能访问；HUD 页面本身不含内容，token 通过 URL 参数传给本地页面脚本。
- 不收集任何遥测数据。

## 路线图

- **v0.1**：守护进程 + CLI 核心流式管线；Claude Code / Codex / Orca 接入；Edge TTS / 系统语音；剪贴板 / 管道 / 文件；同步字幕 HUD；缓存与去重；跨平台单文件二进制
- **v0.2**：菜单栏 / 托盘常驻 + 全局热键 + 剪贴板监听（复制即讲）；HUD 粘贴框；配置热加载；Windows SAPI 中文编码修复；三平台 CI 矩阵 + Release 自动构建
- **v0.3**：精选音色预设 + `earful voices` 试听 / 切换；Edge TTS 升级 96kbps 高清音频；新增 `tts.pitch` 与更从容的默认语速（-5%）；`earful setup` 支持选音色与语速
- **v0.4**：登录自启 `earful autostart on|off|status`（macOS LaunchAgent / Windows 注册表 / Linux systemd 用户服务）；TTS provider 插件化（Edge / 系统 / OpenAI 兼容 TTS / Azure 官方语音，按 provider 配置 Key/模型/区域）
- **v0.5（当前）**：网页设置向导 `/setup`（一键接入 agent、填模型 Key、选语音并试听、开关自启/托盘/剪贴板监听、说一句试试）；一条命令安装后自动打开设置页
- **v0.6**：按语言自动选音色；本地 TTS（CosyVoice 等）与更多云端 provider（ElevenLabs、火山等）；更多 agent 适配器（Cursor、Gemini CLI 等）；精确续播（mpv IPC）；交互追问（「再讲简单点」）、语音指令、远程 / SSH 会话回传本机播放

## 参与贡献

欢迎 Issue 和 PR：新的 agent 适配器、更好的讲课提示词、Linux / Windows 体验改进、文档翻译都很有价值。提交前请跑一下 `bun test` 和 `bunx tsc --noEmit`。

## License

[MIT](./LICENSE)
