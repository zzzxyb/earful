export const SETUP_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Earful 设置</title>
<style>
  :root {
    --bg: #f6f5f1;
    --surface: #ffffff;
    --surface-2: #faf9f6;
    --border: #e5e2d9;
    --border-strong: #d2cec2;
    --text: #1e2521;
    --muted: #5f6862;
    --faint: #8b938d;
    --accent: #1f6f50;
    --accent-hover: #185a40;
    --accent-soft: #e8f2ed;
    --ok: #1c7a4f;
    --ok-bg: #eaf5ef;
    --ok-border: #b9dfca;
    --warn: #8a5b00;
    --warn-bg: #fbf2dd;
    --warn-border: #ecd59a;
    --err: #b42318;
    --err-bg: #fdeeec;
    --err-border: #f3c1bb;
    --info: #3f5468;
    --info-bg: #eef2f6;
    --info-border: #cfd9e3;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB",
      "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
    font-size: 15px;
    line-height: 1.6;
    padding: 28px 20px 64px;
  }
  .wrap { max-width: 860px; margin: 0 auto; }

  header.topbar {
    display: flex; align-items: center; justify-content: space-between; gap: 16px;
    flex-wrap: wrap; padding-bottom: 18px; margin-bottom: 22px; border-bottom: 1px solid var(--border);
  }
  .brand { display: flex; align-items: center; gap: 12px; }
  .mark {
    width: 38px; height: 38px; border-radius: 10px; background: var(--accent);
    display: grid; place-items: center; color: #fff;
  }
  .brand h1 { margin: 0; font-size: 18px; font-weight: 700; letter-spacing: 0.2px; line-height: 1.2; }
  .brand p { margin: 2px 0 0; font-size: 12.5px; color: var(--muted); }
  .top-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }

  .card {
    background: var(--surface); border: 1px solid var(--border); border-radius: 14px;
    padding: 22px 24px; margin-bottom: 16px;
    box-shadow: 0 1px 2px rgba(30, 37, 33, 0.04);
  }
  .card-head { display: flex; gap: 12px; align-items: flex-start; margin-bottom: 14px; }
  .num {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: var(--faint);
    border: 1px solid var(--border); border-radius: 6px; padding: 2px 6px; margin-top: 2px; background: var(--surface-2);
  }
  .card h2 { margin: 0; font-size: 16px; font-weight: 650; line-height: 1.4; }
  .card-head .sub { margin: 3px 0 0; color: var(--muted); font-size: 13px; line-height: 1.5; }

  .hint { color: var(--muted); font-size: 13px; }
  .path { color: var(--faint); font-size: 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; word-break: break-all; margin-top: 2px; }
  .pill {
    display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 12px; font-weight: 600;
    border: 1px solid transparent; line-height: 1.6; white-space: nowrap;
  }
  .pill.on { color: var(--ok); background: var(--ok-bg); border-color: var(--ok-border); }
  .pill.off { color: var(--muted); background: var(--surface-2); border-color: var(--border); }
  .pill.warn { color: var(--warn); background: var(--warn-bg); border-color: var(--warn-border); }

  .agent-row, .misc-row {
    display: flex; align-items: center; justify-content: space-between; gap: 18px;
    padding: 14px 0; border-top: 1px solid var(--border);
  }
  .agent-row:first-child, .misc-row:first-child { border-top: 0; padding-top: 2px; }
  .agent-row:last-child, .misc-row:last-child { padding-bottom: 2px; }
  .row-info { min-width: 0; }
  .row-title { font-size: 14.5px; font-weight: 600; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

  .status-line {
    font-size: 13.5px; color: var(--muted); background: var(--surface-2);
    border: 1px solid var(--border); border-radius: 9px; padding: 9px 12px; margin-bottom: 14px;
    word-break: break-word;
  }
  .status-line strong { color: var(--text); font-weight: 600; }

  button {
    font: inherit; font-size: 13.5px; font-weight: 600; color: var(--text);
    background: var(--surface); border: 1px solid var(--border-strong);
    padding: 7px 14px; border-radius: 8px; cursor: pointer; line-height: 1.45;
    transition: background 0.12s ease, border-color 0.12s ease;
    white-space: nowrap;
  }
  button:hover:not(:disabled) { background: var(--surface-2); border-color: #b9b4a6; }
  button:active:not(:disabled) { background: #f1efe8; }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
  button.primary:hover:not(:disabled) { background: var(--accent-hover); border-color: var(--accent-hover); }
  button.primary:active:not(:disabled) { background: #134a34; }
  button.ghost { background: transparent; border-color: transparent; color: var(--muted); }
  button.ghost:hover:not(:disabled) { background: var(--surface-2); border-color: var(--border); color: var(--text); }
  button.chip { padding: 4px 11px; font-size: 12.5px; font-weight: 500; border-radius: 999px; border-color: var(--border); background: var(--surface-2); color: var(--muted); }
  button.chip:hover:not(:disabled) { color: var(--text); border-color: var(--border-strong); background: var(--surface); }
  button.small { padding: 5px 11px; font-size: 12.5px; }
  a.link {
    color: var(--accent); text-decoration: none; font-size: 13.5px; font-weight: 600;
    padding: 6px 10px; border-radius: 8px;
  }
  a.link:hover { background: var(--accent-soft); }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 14px; }

  .presets { display: flex; flex-wrap: wrap; gap: 7px; margin-bottom: 14px; align-items: center; }
  .presets .label { font-size: 12.5px; color: var(--faint); margin-right: 2px; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .grid3 { display: grid; grid-template-columns: 1.3fr 1.3fr 0.9fr; gap: 12px; }
  .field { display: flex; flex-direction: column; gap: 5px; margin-bottom: 11px; }
  .field label { font-size: 12.5px; color: var(--muted); font-weight: 600; }
  .field input, .field select {
    font: inherit; font-size: 14px; color: var(--text); background: var(--surface);
    border: 1px solid var(--border-strong); border-radius: 8px; padding: 8px 10px; outline: none; width: 100%;
  }
  .field input:focus, .field select:focus { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(31, 111, 80, 0.12); }
  .field input::placeholder { color: #a3aaa4; }
  .check { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); margin: 2px 0 4px; cursor: pointer; }
  .check input { width: 15px; height: 15px; accent-color: var(--accent); }
  .hidden { display: none !important; }
  .note { font-size: 12.5px; color: var(--faint); margin-top: 10px; }

  .feedback {
    display: none; margin-top: 12px; padding: 9px 12px; border-radius: 8px;
    font-size: 13px; line-height: 1.55; border: 1px solid transparent; white-space: pre-wrap; word-break: break-word;
  }
  .feedback.show { display: block; }
  .feedback.ok { color: var(--ok); background: var(--ok-bg); border-color: var(--ok-border); }
  .feedback.err { color: var(--err); background: var(--err-bg); border-color: var(--err-border); }
  .feedback.info { color: var(--info); background: var(--info-bg); border-color: var(--info-border); }
  .feedback.working { color: var(--warn); background: var(--warn-bg); border-color: var(--warn-border); }

  #previewAudio { width: 100%; margin-top: 12px; height: 38px; }
  .test-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .test-row button { padding: 10px 18px; font-size: 14px; }
  footer { text-align: center; color: var(--faint); font-size: 12px; margin-top: 22px; word-break: break-all; }
  #pageFeedback { margin-bottom: 16px; }
  @media (max-width: 700px) {
    body { padding: 16px 12px 40px; }
    .card { padding: 16px; }
    .grid2, .grid3 { grid-template-columns: 1fr; }
    .agent-row, .misc-row { align-items: flex-start; flex-direction: column; gap: 10px; }
  }
</style>
</head>
<body>
<div class="wrap">
  <header class="topbar">
    <div class="brand">
      <div class="mark" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 14v-2a8 8 0 0 1 16 0v2"/>
          <rect x="3" y="14" width="4" height="6" rx="1.5"/>
          <rect x="17" y="14" width="4" height="6" rx="1.5"/>
        </svg>
      </div>
      <div>
        <h1>Earful 设置</h1>
        <p>配置好后，在 Orca / Claude Code / Codex 里正常提问即可</p>
      </div>
    </div>
    <div class="top-actions">
      <a class="link" id="hudLink" href="/">打开字幕面板</a>
      <button class="ghost small" id="btnRefresh">刷新状态</button>
    </div>
  </header>

  <div id="pageFeedback" class="feedback"></div>

  <section class="card">
    <div class="card-head">
      <span class="num">1</span>
      <div>
        <h2>接入你的 Agent</h2>
        <p class="sub">点击「接入」后，对应工具里每轮回答结束都会自动讲解；原配置会备份，随时可断开还原。以后也可以在菜单栏图标里的「打开设置…」回到本页。</p>
      </div>
    </div>
    <div id="agentsBox"></div>
    <div class="feedback" id="agentsFeedback"></div>
  </section>

  <section class="card">
    <div class="card-head">
      <span class="num">2</span>
      <div>
        <h2>大模型</h2>
        <p class="sub">用来把 AI 的长回答改写成老师风格的口语讲稿。支持任何 OpenAI 兼容接口；不配置时只会直接朗读要点。</p>
      </div>
    </div>
    <div class="status-line" id="llmStatus">加载中…</div>
    <div class="presets">
      <span class="label">常用服务：</span>
      <button class="chip" data-preset="deepseek">DeepSeek</button>
      <button class="chip" data-preset="openai">OpenAI</button>
      <button class="chip" data-preset="qwen">通义千问</button>
      <button class="chip" data-preset="ollama">Ollama（本地）</button>
      <button class="chip" data-preset="custom">自定义</button>
    </div>
    <div class="grid2">
      <div class="field">
        <label for="llmBase">Base URL</label>
        <input id="llmBase" placeholder="https://api.deepseek.com/v1" autocomplete="off" />
      </div>
      <div class="field">
        <label for="llmModel">模型</label>
        <input id="llmModel" placeholder="deepseek-chat" autocomplete="off" />
      </div>
    </div>
    <div class="field">
      <label for="llmKey">API Key</label>
      <input id="llmKey" type="password" placeholder="粘贴 API Key（只保存在本机）" autocomplete="new-password" />
    </div>
    <label class="check"><input type="checkbox" id="llmEnabled" /> 启用大模型改写（关闭后直接朗读要点，不消耗 API）</label>
    <div class="actions">
      <button class="primary" id="btnSaveLlm">保存</button>
      <button id="btnTestLlm">测试连接</button>
      <button class="ghost small hidden" id="btnClearLlmKey">清除已保存的 Key</button>
    </div>
    <div class="feedback" id="llmFeedback"></div>
    <div class="note">API Key 只保存在本机 ~/.earful/config.json（仅当前用户可读），不会上传到 Earful 的任何服务器。</div>
  </section>

  <section class="card">
    <div class="card-head">
      <span class="num">3</span>
      <div>
        <h2>语音</h2>
        <p class="sub">默认使用免费的 Edge 神经网络语音；也可以换成本机系统语音、OpenAI 兼容 TTS 或 Azure 官方语音。</p>
      </div>
    </div>
    <div class="grid2">
      <div class="field">
        <label for="ttsProvider">语音引擎</label>
        <select id="ttsProvider">
          <option value="auto">Edge 神经网络语音（推荐，失败自动退回系统语音）</option>
          <option value="edge">只用 Edge 神经网络语音</option>
          <option value="system">本机系统语音（离线）</option>
          <option value="openai">OpenAI 兼容 TTS（需要 Key）</option>
          <option value="azure">Azure 官方语音（需要 Key 和区域）</option>
        </select>
      </div>
      <div class="field" id="ttsVoiceField">
        <label for="ttsVoice">音色</label>
        <select id="ttsVoice"></select>
      </div>
    </div>

    <div id="ttsOpenaiFields" class="hidden">
      <div class="grid3">
        <div class="field">
          <label for="ttsBaseUrl">Base URL</label>
          <input id="ttsBaseUrl" placeholder="https://api.openai.com/v1" autocomplete="off" />
        </div>
        <div class="field">
          <label for="ttsModel">模型</label>
          <input id="ttsModel" placeholder="gpt-4o-mini-tts" autocomplete="off" />
        </div>
        <div class="field">
          <label for="ttsOpenaiVoice">OpenAI 音色</label>
          <input id="ttsOpenaiVoice" placeholder="alloy / coral / nova / sage" autocomplete="off" />
        </div>
      </div>
    </div>

    <div id="ttsAzureFields" class="hidden">
      <div class="grid2">
        <div class="field">
          <label for="ttsRegion">Azure 区域</label>
          <input id="ttsRegion" placeholder="eastasia / southeastasia / westus" autocomplete="off" />
        </div>
        <div class="field">
          <label for="ttsAzureVoice">Azure 音色</label>
          <input id="ttsAzureVoice" placeholder="zh-CN-XiaoxiaoNeural" autocomplete="off" />
        </div>
      </div>
    </div>

    <div id="ttsKeyField" class="field hidden">
      <label for="ttsKey">语音引擎 API Key</label>
      <input id="ttsKey" type="password" placeholder="粘贴 TTS API Key（留空则保持已保存的 Key）" autocomplete="new-password" />
    </div>

    <div class="grid2" id="ttsProsodyFields">
      <div class="field">
        <label for="ttsRate">语速</label>
        <input id="ttsRate" placeholder="-5%" autocomplete="off" />
      </div>
      <div class="field">
        <label for="ttsPitch">音调（Edge / Azure 生效）</label>
        <input id="ttsPitch" placeholder="+0Hz" autocomplete="off" />
      </div>
    </div>

    <div class="status-line hidden" id="ttsSystemNote">系统语音（say / SAPI / spd-say）无法在网页里试听；保存后点底部「说一句试试」即可用本机语音播放。</div>

    <div class="actions">
      <button class="primary" id="btnSaveTts">保存</button>
      <button id="btnPreview">试听当前音色</button>
      <button class="ghost small hidden" id="btnClearTtsKey">清除已保存的 TTS Key</button>
    </div>
    <audio id="previewAudio" class="hidden" controls></audio>
    <div class="feedback" id="ttsFeedback"></div>
    <div class="note" id="ttsHint">修改音色后先点「保存」再试听；任何在线语音失败都会自动退回系统语音，不会静音。</div>
  </section>

  <section class="card">
    <div class="card-head">
      <span class="num">4</span>
      <div>
        <h2>启动与便利功能</h2>
      </div>
    </div>
    <div class="misc-row">
      <div class="row-info">
        <div class="row-title">登录自启 <span class="pill off" id="autostartPill">—</span></div>
        <div class="hint" id="autostartDetail">登录电脑后自动启动守护进程和菜单栏助手</div>
      </div>
      <button class="small" id="btnAutostart">开启</button>
    </div>
    <div class="misc-row">
      <div class="row-info">
        <div class="row-title">菜单栏 / 托盘助手 <span class="pill off" id="trayPill">—</span></div>
        <div class="hint" id="trayDetail">菜单栏图标里有「打开设置…」「讲解剪贴板」、暂停/继续、打开字幕面板等；全局热键 macOS ⌥⇧S / Windows Ctrl+Alt+S</div>
      </div>
      <button class="small" id="btnTray">启动</button>
    </div>
    <div class="misc-row">
      <div class="row-info">
        <div class="row-title">自动讲解复制的回答 <span class="pill off" id="clipboardPill">—</span></div>
        <div class="hint" id="clipboardDetail">复制一段够长的文本（默认 ≥ 120 字）就自动讲解</div>
      </div>
      <button class="small" id="btnClipboard">开启</button>
    </div>
    <div class="feedback" id="miscFeedback"></div>
  </section>

  <section class="card">
    <div class="card-head">
      <span class="num">5</span>
      <div>
        <h2>试一下</h2>
        <p class="sub">用当前配置讲一句话，确认大模型和语音链路都正常；状态会显示在下面。</p>
      </div>
    </div>
    <div class="test-row">
      <button class="primary" id="btnTestSpeak">说一句试试</button>
      <a class="link" id="hudLink2" href="/">打开同步字幕面板</a>
    </div>
    <div class="feedback" id="testFeedback"></div>
  </section>

  <footer id="footer">Earful</footer>
</div>

<script>
(function () {
  var token = new URLSearchParams(location.search).get('token') || '';
  var S = null;
  var audioEl = null;
  var previewUrl = null;
  var speakPollTimer = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function setFeedback(id, message, kind) {
    var el = $(id);
    if (!el) return;
    if (!message) { el.className = 'feedback'; el.textContent = ''; return; }
    el.textContent = message;
    el.className = 'feedback show ' + (kind || 'info');
  }
  function api(path, body) {
    var opts = { method: body === undefined ? 'GET' : 'POST', headers: { 'x-earful-token': token } };
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    return fetch(path, opts).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        if (r.ok && j && j.ok !== false) return j;
        var msg = (j && (j.error || (j.errors && j.errors[0]))) || ('请求失败（HTTP ' + r.status + '）');
        throw new Error(msg);
      });
    });
  }
  function busy(btn, on, text) {
    if (!btn) return;
    if (on) { btn.dataset.old = btn.textContent; btn.textContent = text || '处理中…'; btn.disabled = true; }
    else { btn.textContent = btn.dataset.old || btn.textContent; btn.disabled = false; }
  }
  function withBusy(btn, text, fn) {
    busy(btn, true, text);
    return Promise.resolve().then(fn).then(function (v) { busy(btn, false); return v; }, function (e) { busy(btn, false); throw e; });
  }

  // ---------------------------------------------------------------- agents

  function renderAgents() {
    var box = $('agentsBox');
    box.innerHTML = '';
    S.agents.forEach(function (a) {
      var row = document.createElement('div');
      row.className = 'agent-row';
      var info = document.createElement('div');
      info.className = 'row-info';
      info.innerHTML = '<div class="row-title">' + esc(a.name) +
        ' <span class="pill ' + (a.enabled ? 'on' : 'off') + '">' + (a.enabled ? '已接入' : '未接入') + '</span>' +
        (a.id === 'orca' && !a.available ? ' <span class="pill warn">未找到 orca</span>' : '') +
        '</div><div class="hint">' + esc(a.detail) + '</div>' +
        (a.configPath ? '<div class="path">' + esc(a.configPath) + '</div>' : '');
      var btn = document.createElement('button');
      btn.className = a.enabled ? 'small' : 'primary small';
      btn.textContent = a.enabled ? '断开' : '接入';
      btn.addEventListener('click', function () {
        setFeedback('agentsFeedback', (a.enabled ? '正在断开 ' : '正在接入 ') + a.name + '…', 'working');
        withBusy(btn, a.enabled ? '断开中…' : '接入中…', function () {
          return api('/api/setup/agent', { agent: a.id, enabled: !a.enabled });
        }).then(function (res) {
          applyStatus(res.status);
          setFeedback('agentsFeedback', res.message || '已更新', res.ok ? 'ok' : 'err');
        }).catch(function (err) { setFeedback('agentsFeedback', err.message, 'err'); });
      });
      row.appendChild(info);
      row.appendChild(btn);
      box.appendChild(row);
    });
  }

  // ---------------------------------------------------------------- LLM

  var LLM_PRESETS = {
    deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    qwen: { baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
    ollama: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b' }
  };

  function renderLlm() {
    var l = S.llm;
    var statusText;
    if (!l.enabled) statusText = '大模型改写已关闭：会直接朗读回答要点（不调用任何模型）';
    else if (!l.hasKey) statusText = '还没有配置模型 Key：当前会直接朗读回答要点';
    else statusText = '<strong>' + esc(l.model) + '</strong> @ ' + esc(l.baseUrl) + ' · Key ' + esc(l.keyMasked);
    $('llmStatus').innerHTML = statusText;
    $('llmBase').value = l.baseUrl;
    $('llmModel').value = l.model;
    $('llmEnabled').checked = l.enabled;
    $('llmKey').value = '';
    $('llmKey').placeholder = l.hasKey ? ('已保存 ' + l.keyMasked + '，留空则保持不变') : '粘贴 API Key（只保存在本机）';
    $('btnClearLlmKey').classList.toggle('hidden', !l.hasKey);
  }

  function llmFormPatch() {
    var patch = { baseUrl: $('llmBase').value.trim(), model: $('llmModel').value.trim(), enabled: $('llmEnabled').checked };
    var key = $('llmKey').value.trim();
    if (key) patch.apiKey = key;
    return patch;
  }

  function saveLlm(silent) {
    return api('/api/setup/config', { llm: llmFormPatch() }).then(function (res) {
      applyStatus(res.status);
      if (!silent) setFeedback('llmFeedback', '已保存，即时生效。', 'ok');
      return true;
    }).catch(function (err) {
      setFeedback('llmFeedback', '保存失败：' + err.message, 'err');
      return false;
    });
  }

  // ---------------------------------------------------------------- TTS

  function fillVoiceSelect(voices, current) {
    var sel = $('ttsVoice');
    sel.innerHTML = '';
    var found = false;
    voices.forEach(function (v) {
      var opt = document.createElement('option');
      opt.value = v.name;
      opt.textContent = v.label + ' · ' + v.desc;
      sel.appendChild(opt);
      if (v.name === current) found = true;
    });
    if (!found && current) {
      var extra = document.createElement('option');
      extra.value = current;
      extra.textContent = current + '（自定义）';
      sel.appendChild(extra);
    }
    sel.value = current || (voices[0] && voices[0].name) || '';
  }

  function updateTtsVisibility() {
    var p = $('ttsProvider').value;
    var isOpenai = p === 'openai';
    var isAzure = p === 'azure';
    var isSystem = p === 'system';
    $('ttsVoiceField').classList.toggle('hidden', isOpenai || isAzure);
    $('ttsOpenaiFields').classList.toggle('hidden', !isOpenai);
    $('ttsAzureFields').classList.toggle('hidden', !isAzure);
    $('ttsKeyField').classList.toggle('hidden', !(isOpenai || isAzure));
    $('ttsProsodyFields').classList.toggle('hidden', isSystem);
    $('ttsSystemNote').classList.toggle('hidden', !isSystem);
    $('btnPreview').disabled = isSystem;
    $('ttsHint').textContent = isSystem
      ? '当前使用本机系统语音（离线）；保存后点底部「说一句试试」即可播放。'
      : '修改音色后先点「保存」再试听；任何在线语音失败都会自动退回系统语音，不会静音。';
  }

  function renderTts() {
    var t = S.tts;
    $('ttsProvider').value = t.provider;
    fillVoiceSelect(t.voices || [], t.voice);
    $('ttsRate').value = t.rate;
    $('ttsPitch').value = t.pitch;
    $('ttsBaseUrl').value = t.baseUrl;
    $('ttsModel').value = t.model;
    $('ttsRegion').value = t.region;
    $('ttsOpenaiVoice').value = /Neural$/i.test(t.voice) ? 'alloy' : t.voice;
    $('ttsAzureVoice').value = t.voice;
    $('ttsKey').value = '';
    $('ttsKey').placeholder = t.hasKey
      ? ('已保存 ' + t.keyMasked + '，留空则保持不变')
      : '粘贴 TTS API Key（仅 openai / azure 需要）';
    $('btnClearTtsKey').classList.toggle('hidden', !t.hasKey);
    updateTtsVisibility();
  }

  function ttsFormPatch() {
    var p = $('ttsProvider').value;
    var patch = { provider: p, rate: $('ttsRate').value.trim(), pitch: $('ttsPitch').value.trim() };
    if (p === 'openai') {
      patch.voice = $('ttsOpenaiVoice').value.trim() || 'alloy';
      patch.baseUrl = $('ttsBaseUrl').value.trim();
      patch.model = $('ttsModel').value.trim();
    } else if (p === 'azure') {
      patch.voice = $('ttsAzureVoice').value.trim() || 'zh-CN-XiaoxiaoNeural';
      patch.region = $('ttsRegion').value.trim();
    } else {
      patch.voice = $('ttsVoice').value;
    }
    var key = $('ttsKey').value.trim();
    if (key && (p === 'openai' || p === 'azure')) patch.apiKey = key;
    return patch;
  }

  function saveTts(silent) {
    return api('/api/setup/config', { tts: ttsFormPatch() }).then(function (res) {
      applyStatus(res.status);
      if (!silent) setFeedback('ttsFeedback', '已保存，即时生效。', 'ok');
      return true;
    }).catch(function (err) {
      setFeedback('ttsFeedback', '保存失败：' + err.message, 'err');
      return false;
    });
  }

  function previewTts(btn) {
    setFeedback('ttsFeedback', '正在生成试听音频…', 'working');
    if (audioEl) { try { audioEl.pause(); } catch (e) {} }
    withBusy(btn, '正在生成试听…', function () {
      return saveTts(true).then(function (ok) {
        if (!ok) return;
        if ($('ttsProvider').value === 'system') {
          setFeedback('ttsFeedback', '系统语音无法在网页里试听；保存后点底部「说一句试试」用本机语音播放。', 'info');
          return;
        }
        return fetch('/api/setup/tts-preview', {
          method: 'POST',
          headers: { 'x-earful-token': token, 'Content-Type': 'application/json' },
          body: '{}'
        }).then(function (r) {
          var ct = r.headers.get('content-type') || '';
          if (!r.ok || ct.indexOf('json') >= 0) {
            return r.json().catch(function () { return null; }).then(function (j) {
              throw new Error((j && j.error) || ('试听失败（HTTP ' + r.status + '）'));
            });
          }
          return r.blob();
        }).then(function (blob) {
          if (previewUrl) { try { URL.revokeObjectURL(previewUrl); } catch (e) {} }
          previewUrl = URL.createObjectURL(blob);
          if (!audioEl) audioEl = $('previewAudio');
          audioEl.src = previewUrl;
          audioEl.classList.remove('hidden');
          var voiceLabel = $('ttsProvider').value === 'openai' ? $('ttsOpenaiVoice').value :
            ($('ttsProvider').value === 'azure' ? $('ttsAzureVoice').value : $('ttsVoice').value);
          var p = audioEl.play();
          if (p && p.catch) {
            p.then(function () {
              setFeedback('ttsFeedback', '正在试听：' + voiceLabel, 'ok');
            }).catch(function () {
              setFeedback('ttsFeedback', '试听音频已生成（见上方播放器），浏览器阻止了自动播放，点播放器即可收听。', 'info');
            });
          } else {
            setFeedback('ttsFeedback', '正在试听：' + voiceLabel, 'ok');
          }
        });
      });
    }).catch(function (err) {
      setFeedback('ttsFeedback', '试听失败：' + err.message, 'err');
    });
  }

  // ---------------------------------------------------------------- misc

  function renderMisc() {
    var a = S.autostart;
    $('autostartPill').textContent = a.enabled ? '已开启' : '未开启';
    $('autostartPill').className = 'pill ' + (a.enabled ? 'on' : 'off');
    $('autostartDetail').textContent = a.enabled ? a.detail : '登录电脑后自动启动守护进程和菜单栏助手';
    $('btnAutostart').textContent = a.enabled ? '关闭' : '开启';

    var t = S.tray;
    $('trayPill').textContent = !t.supported ? 'Linux 暂不支持' : (t.running ? '运行中' : '未运行');
    $('trayPill').className = 'pill ' + (t.supported && t.running ? 'on' : 'off');
    $('trayDetail').textContent = !t.supported
      ? 'Linux 没有统一的托盘/热键标准：可开启下方「自动讲解复制的回答」，并在系统设置里把快捷键绑定到命令 earful --force --source clipboard'
      : '菜单栏图标里有「打开设置…」「讲解剪贴板」、暂停/继续、打开字幕面板等；全局热键 macOS ⌥⇧S / Windows Ctrl+Alt+S';
    $('btnTray').classList.toggle('hidden', !t.supported);
    $('btnTray').textContent = t.running ? '停止' : '启动';

    var c = S.clipboard;
    $('clipboardPill').textContent = c.watch ? (c.watching ? '已开启 · 监听中' : '已开启') : '未开启';
    $('clipboardPill').className = 'pill ' + (c.watch ? 'on' : 'off');
    $('clipboardDetail').textContent = '复制一段够长的文本（默认 ≥ ' + c.minChars + ' 字）就自动讲解' +
      (S.platform === 'win32' ? '；Windows 上需要托盘助手在运行' : '');
    $('btnClipboard').textContent = c.watch ? '关闭' : '开启';
  }

  function applyStatus(status) {
    if (!status) return;
    S = status;
    renderAgents();
    renderLlm();
    renderTts();
    renderMisc();
    $('footer').textContent = 'Earful v' + S.version + ' · 配置文件：' + S.configPath;
  }

  function loadStatus() {
    return api('/api/setup/status').then(function (res) { applyStatus(res.status); })
      .catch(function (err) { setFeedback('pageFeedback', '无法读取状态：' + err.message, 'err'); });
  }

  // ---------------------------------------------------------------- events

  document.querySelectorAll('[data-preset]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var key = btn.getAttribute('data-preset');
      var preset = LLM_PRESETS[key];
      if (!preset) {
        $('llmBase').focus();
        setFeedback('llmFeedback', '填写任意 OpenAI 兼容接口的 Base URL、模型和 Key，然后点「保存」。', 'info');
        return;
      }
      $('llmBase').value = preset.baseUrl;
      $('llmModel').value = preset.model;
      if (key === 'ollama' && !$('llmKey').value.trim()) {
        $('llmKey').value = 'ollama';
        setFeedback('llmFeedback', '已填入 Ollama 本地地址和默认模型。Ollama 不需要真实 Key，已填入占位值 ollama；点「保存」后生效。', 'info');
      } else {
        setFeedback('llmFeedback', '已填入 ' + btn.textContent + ' 的地址和模型，补上 API Key 后点「保存」。', 'info');
      }
      if (key !== 'ollama') $('llmKey').focus();
    });
  });

  $('btnRefresh').addEventListener('click', function () {
    var btn = this;
    withBusy(btn, '刷新中…', loadStatus).then(function () {
      setFeedback('pageFeedback', '状态已刷新。', 'ok');
      setTimeout(function () { setFeedback('pageFeedback', ''); }, 2500);
    });
  });

  $('btnSaveLlm').addEventListener('click', function () {
    var btn = this;
    setFeedback('llmFeedback', '正在保存…', 'working');
    withBusy(btn, '保存中…', function () { return saveLlm(false); });
  });

  $('btnTestLlm').addEventListener('click', function () {
    var btn = this;
    setFeedback('llmFeedback', '正在保存配置并测试连接…', 'working');
    var started = Date.now();
    withBusy(btn, '测试中…', function () {
      return saveLlm(true).then(function (ok) {
        if (!ok) return null;
        return api('/api/setup/llm-test', {});
      });
    }).then(function (res) {
      if (!res) return;
      var secs = ((Date.now() - started) / 1000).toFixed(1);
      setFeedback('llmFeedback', '✓ ' + (res.message || '连接成功') + '（耗时 ' + secs + ' 秒）', 'ok');
    }).catch(function (err) {
      setFeedback('llmFeedback', '✗ 连接失败：' + err.message, 'err');
    });
  });

  $('btnClearLlmKey').addEventListener('click', function () {
    api('/api/setup/config', { llm: { clearApiKey: true } }).then(function (res) {
      applyStatus(res.status);
      setFeedback('llmFeedback', '已清除大模型 API Key。', 'ok');
    }).catch(function (err) { setFeedback('llmFeedback', '清除失败：' + err.message, 'err'); });
  });

  $('ttsProvider').addEventListener('change', function () {
    updateTtsVisibility();
    var p = this.value;
    if (p === 'openai') {
      if (!$('ttsOpenaiVoice').value.trim() || /Neural$/i.test($('ttsOpenaiVoice').value)) $('ttsOpenaiVoice').value = 'alloy';
    } else if (p === 'azure') {
      if (!$('ttsAzureVoice').value.trim() || !/Neural$/i.test($('ttsAzureVoice').value)) $('ttsAzureVoice').value = $('ttsVoice').value || 'zh-CN-XiaoxiaoNeural';
    }
    setFeedback('ttsFeedback', '已切换引擎选项，点「保存」后生效；OpenAI / Azure 需要填写 API Key。', 'info');
  });
  $('btnSaveTts').addEventListener('click', function () {
    var btn = this;
    setFeedback('ttsFeedback', '正在保存…', 'working');
    withBusy(btn, '保存中…', function () { return saveTts(false); });
  });
  $('btnPreview').addEventListener('click', function () { previewTts(this); });
  $('btnClearTtsKey').addEventListener('click', function () {
    api('/api/setup/config', { tts: { clearApiKey: true } }).then(function (res) {
      applyStatus(res.status);
      setFeedback('ttsFeedback', '已清除 TTS API Key。', 'ok');
    }).catch(function (err) { setFeedback('ttsFeedback', '清除失败：' + err.message, 'err'); });
  });

  $('btnAutostart').addEventListener('click', function () {
    var btn = this;
    var target = !S.autostart.enabled;
    setFeedback('miscFeedback', target ? '正在开启登录自启…' : '正在关闭登录自启…', 'working');
    withBusy(btn, '处理中…', function () {
      return api('/api/setup/autostart', { enabled: target });
    }).then(function (res) {
      applyStatus(res.status);
      setFeedback('miscFeedback', res.message || '已更新', res.ok ? 'ok' : 'err');
    }).catch(function (err) { setFeedback('miscFeedback', err.message, 'err'); });
  });

  $('btnTray').addEventListener('click', function () {
    var btn = this;
    var action = S.tray.running ? 'stop' : 'start';
    setFeedback('miscFeedback', action === 'start' ? '正在启动菜单栏 / 托盘助手…' : '正在停止菜单栏 / 托盘助手…', 'working');
    withBusy(btn, action === 'start' ? '启动中…' : '处理中…', function () {
      return api('/api/setup/tray', { action: action });
    }).then(function (res) {
      applyStatus(res.status);
      setFeedback('miscFeedback', res.message || '已更新', res.ok ? 'ok' : 'err');
    }).catch(function (err) { setFeedback('miscFeedback', err.message, 'err'); });
  });

  $('btnClipboard').addEventListener('click', function () {
    var btn = this;
    var target = !S.clipboard.watch;
    setFeedback('miscFeedback', '正在更新…', 'working');
    withBusy(btn, '处理中…', function () {
      return api('/api/setup/config', { clipboard: { watch: target } });
    }).then(function (res) {
      applyStatus(res.status);
      setFeedback('miscFeedback', target ? '已开启：复制一段长文本后会自动讲解。' : '已关闭自动讲解。', 'ok');
    }).catch(function (err) { setFeedback('miscFeedback', err.message, 'err'); });
  });

  function pollSpeech() {
    if (speakPollTimer) { clearTimeout(speakPollTimer); speakPollTimer = null; }
    fetch('/api/status', { headers: { 'x-earful-token': token } }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.ok) return;
      var cur = j.current;
      if (!cur) { setFeedback('testFeedback', '当前没有正在讲解的内容。', 'info'); return; }
      var labels = { starting: '准备中', summarizing: '正在生成讲解稿', speaking: '正在讲解', paused: '已暂停', done: '讲完了', error: '出错了', cancelled: '已停止' };
      var chunks = cur.chunks || [];
      var doneCount = 0;
      chunks.forEach(function (c) { if (c.state === 'done' || c.state === 'skipped') doneCount++; });
      if (cur.status === 'done') {
        setFeedback('testFeedback', '✓ 讲完了：大模型（' + cur.llm + '）和语音（' + cur.tts + '）链路正常。', 'ok');
      } else if (cur.status === 'error') {
        setFeedback('testFeedback', '✗ 讲解出错：' + (cur.error || '未知错误'), 'err');
      } else if (cur.status === 'cancelled') {
        setFeedback('testFeedback', '讲解被停止了。', 'info');
      } else {
        setFeedback('testFeedback', '正在讲解（' + (labels[cur.status] || cur.status) + '，' + doneCount + '/' + chunks.length + ' 句）…', 'working');
        speakPollTimer = setTimeout(pollSpeech, 1000);
      }
    }).catch(function () {});
  }

  $('btnTestSpeak').addEventListener('click', function () {
    var btn = this;
    setFeedback('testFeedback', '正在开始讲解…', 'working');
    withBusy(btn, '正在开始…', function () {
      return api('/api/setup/test', {});
    }).then(function () {
      setFeedback('testFeedback', '已开始讲解，注意听声音（也可以打开字幕面板查看）…', 'info');
      setTimeout(pollSpeech, 600);
    }).catch(function (err) { setFeedback('testFeedback', '启动失败：' + err.message, 'err'); });
  });

  $('llmKey').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('btnSaveLlm').click(); });
  $('ttsKey').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('btnSaveTts').click(); });

  function init() {
    $('hudLink').href = '/?token=' + encodeURIComponent(token);
    $('hudLink2').href = '/?token=' + encodeURIComponent(token);
    if (!token) {
      setFeedback('pageFeedback', '缺少访问令牌：请通过命令 earful setup 打开的链接进入本页面。', 'err');
      $('footer').textContent = '缺少访问令牌';
      return;
    }
    loadStatus();
  }
  init();
})();
</script>
</body>
</html>
`;
