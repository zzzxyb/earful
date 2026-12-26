# 适配器开发指南与本地 API

Earful 的核心不理解任何具体的 agent。所有接入方式只做两件事：

1. 产生一个统一的 `Utterance`；
2. 通过 CLI（`earful`）或本地 HTTP API 把它交给守护进程（`earful daemon`）。

## 统一输入：`Utterance`

```ts
interface Utterance {
  question?: string;   // 用户原始问题（能拿到就带，讲解会更准）
  answer: string;      // AI 的回答正文，必填
  source: string;      // 来源标签：claude-code / codex / orca / cli / 你的名字
  sessionId?: string;  // 上游会话 id（可选）
  force?: boolean;     // 跳过去重（仅手动触发使用）
  useCache?: boolean;  // 优先使用缓存的讲课稿（replay 用）
  noCache?: boolean;   // 不读写讲课稿缓存
}
```

一段回答的处理链路（`src/core/pipeline.ts`）：

```
Utterance → 归一化 → LLM 改写讲课稿（流式）→ 流式分句 → TTS（按句）→ 播放队列
```

- 没有配置 LLM 或调用失败：自动退回 `extractiveScript()`（清理 Markdown/代码块后朗读要点）。
- Edge TTS 失败：自动退回系统语音。
- 相同 `answer`（忽略空白差异）在 `playback.dedupeWindowSec`（默认 90 秒）内只讲一次，跨适配器去重。
- 讲课稿缓存键包含：`answerHash | questionHash | LLM baseUrl | LLM model | durationSec | PROMPT_VERSION`。改了提示词请递增 `src/core/prompt.ts` 里的 `PROMPT_VERSION`。

## 本地 HTTP API

守护进程只监听 `127.0.0.1:<daemon.port>`（默认 47821），除 `/health` 与 HUD 静态页面外，所有 `/api/*` 请求都需要携带 token（读取 `~/.earful/token`，或通过 `earful` CLI 自动处理）：

```
x-earful-token: <token>
```

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/health` | `{ ok, name: "earful", version, pid, uptimeMs }`，无需鉴权 |
| GET | `/` | HUD 页面（`?token=...` 由页面脚本用于连 SSE） |
| POST | `/api/utterance` | 提交 `{ "utterance": Utterance }`（也接受直接传 Utterance 字段）；返回 `{ ok, sessionId, deduped, cached }` |
| GET | `/api/status` | `{ ok, current: SessionSnapshot \| null, recent: RecentSummary[], config }` |
| POST | `/api/control` | `{ "action": "pause" \| "resume" \| "skip" \| "stop" \| "replay" }` |
| GET | `/api/events` | SSE 事件流（`snapshot`、`session:start`、`script:delta`、`script:reset`、`chunk:add`、`chunk:start`、`chunk:end`、`chunk:skip`、`status`、`warning`、`session:done`、`session:error`、`session:cancelled`） |
| GET | `/api/history` | 最近 30 条成功讲解记录 |
| POST | `/api/reload` | 检查 `config.json` 的 mtime，有变化则立即重载（返回 `{ ok, reloaded }`）；`earful config set` / `earful setup` 会自动调用，守护进程在每次新讲解与状态查询时也会自动检查 |

> 配置热加载会更新 LLM、TTS、脚本、缓存、去重、Orca 监听和剪贴板监听；`daemon.port` 需要重启守护进程才生效。

示例：

```bash
TOKEN=$(cat ~/.earful/token)
curl -s http://127.0.0.1:47821/api/utterance \
  -H "x-earful-token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"utterance":{"source":"my-agent","question":"为什么缓存会失效？","answer":"..."}}'
```

## 现有适配器

### Claude Code（push：hook）

- 安装：`installClaudeHook()`（`src/integrations/claude-hooks.ts`）向 `~/.claude/settings.json` 的 `hooks.Stop` 追加一条 `{"type":"command","command":"<earful> hook claude-code","timeout":60}`，保留其他 hook 与设置；首次修改前备份 `.earful.bak`；卸载只移除包含 `hook claude-code` 的条目。
- 运行时：`earful hook claude-code` 从 stdin 读取 hook JSON（`session_id`、`transcript_path`、`hook_event_name`、`last_assistant_message`）。
- 解析：`parseClaudeTranscript()` 逐行读 JSONL：
  - `type: "user"` 且内容为纯 `tool_result` 的记录不会重置当前问题；
  - 去掉 `<system-reminder>` 等注入标签，跳过 `isMeta`、slash 命令（`<command-name>` 等）和 `isSidechain` 子代理记录；
  - 问题 = 最后一条真实用户文本；回答 = 该问题之后全部 `assistant` 文本块（忽略 `thinking` / `tool_use`）。
  - 读不到 transcript 时退回 hook 里的 `last_assistant_message`。
- hook 必须快速退出且不能影响 agent：所有异常只写 `~/.earful/earful.log`，进程始终以 0 退出。

### Codex（push：notify）

- 安装：`setCodexNotify()`（`src/integrations/codex-notify.ts`）只替换 `~/.codex/config.toml` 顶层的 `notify = [...]` 赋值，其余内容逐字节保留；支持多行数组、单引号字符串与注释。
- 保留已有 notify：`~/.earful/hooks.json` 记录原来的命令数组；`earful hook codex` 每次都会把原始 JSON 作为最后一个参数转发给原命令（例如 Computer Use），再交给守护进程。卸载时恢复原值或删除插入行。
- 解析：`parseCodexNotify()` 接收 `agent-turn-complete` 事件，取 `last-assistant-message` 为回答、`input-messages` 最后一条为问题、`thread-id` 为 sessionId；其他事件类型忽略（但仍会转发给原 notify）。

### Orca（pull：轮询）

- 无需修改 Orca 配置。`OrcaWatcher`（`src/integrations/orca-watch.ts`）在守护进程内每 `adapters.orcaPollMs` 毫秒执行 `orca agent list --json`。
- 第一次看到的会话只记录基线（`orcaSessionId → { state, updatedAt }`），不会讲历史回答；之后会话进入 `done` 且 `updatedAt` 变化时，调用 `orca agent read orca_session_id:<id> --limit 12 --json`。
- `extractOrcaUtterance()` 从 `result.entries` 里取最后一条 `kind=message, role=assistant` 作为回答，其前最近一条 `role=user` 作为问题。
- 读取失败会回滚 seen 状态，下一次轮询重试；列表失败每分钟最多记一次日志。
- CLI 查找顺序：`EARFUL_ORCA_BIN` → PATH 中的 `orca` → 平台常见安装路径（macOS `/Applications/Orca.app/Contents/Resources/bin/orca` 等）。

## 新增一个适配器

### 情况 A：agent 支持 hook / 完成回调（推荐）

1. 在 `src/adapters/<name>.ts` 写纯函数 `parse<Name>Event(raw): Utterance | null`，并配单元测试（参考 `tests/codex.test.ts`）。
2. 在 `src/cli.ts` 的 `cmdHook` 里增加一个分支：读 stdin 或 argv 中的 JSON → 解析 → `sendUtterance(config, utterance)`。出错只写日志并退出 0。
3. 在 `src/setup.ts` 增加安装/卸载逻辑（写配置文件前备份、保留用户已有配置、支持幂等），并在 `src/integrations/` 写对应的安全读写模块和测试（参考 `tests/hooks.test.ts`、`tests/setup.test.ts`）。
4. 在 `earful doctor` 里显示安装状态，更新 README 的支持表。

### 情况 B：agent 没有 hook，但有会话记录文件或查询命令

参考 `OrcaWatcher`：写一个轮询器（依赖注入 `list/read` 接口方便测试），由 `EarfulDaemon.start()` 启动。要点：

- 启动时基线化已有会话，不重播历史；
- 用 `updatedAt` / 消息 id 检测变化，避免重复触发；
- 同一回答的跨适配器去重由守护进程负责（按回答哈希），适配器不用重复做；
- 所有异常都要吞掉并限频记日志，不能拖垮守护进程。

### 情况 C：任何能执行命令的工具

不需要写代码：

```bash
some-agent ... | earful
earful -f /tmp/answer.md -q "用户的问题"
# 或直接调用本地 API（见上）
```

## 调试

```bash
EARFUL_HOME=/tmp/earful-dev EARFUL_PORT=47899 bun src/cli.ts doctor
tail -f ~/.earful/earful.log          # 守护进程与 hook 日志
earful config set tts.provider system # 离线调试，避免每次联网合成
```
