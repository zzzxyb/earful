export const SETUP_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Earful · 设置</title>
<style>
  :root {
    --bg: #0a0e1a;
    --panel: rgba(20, 27, 46, 0.84);
    --panel-2: rgba(28, 37, 62, 0.72);
    --border: rgba(148, 163, 184, 0.16);
    --text: #e8edf9;
    --muted: #93a0bd;
    --faint: #6b7896;
    --accent: #7c5cff;
    --accent-2: #22d3ee;
    --green: #34d399;
    --amber: #fbbf24;
    --red: #f87171;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    min-height: 100vh;
    background:
      radial-gradient(900px 500px at 12% -10%, rgba(124, 92, 255, 0.22), transparent 60%),
      radial-gradient(800px 460px at 100% 0%, rgba(34, 211, 238, 0.14), transparent 55%),
      var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB",
      "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
    line-height: 1.6;
    padding: 26px 20px 60px;
  }
  .wrap { max-width: 920px; margin: 0 auto; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; margin-bottom: 18px; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .logo {
    width: 42px; height: 42px; border-radius: 12px;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    display: grid; place-items: center; font-size: 21px;
    box-shadow: 0 8px 26px rgba(124, 92, 255, 0.35);
  }
  .brand h1 { margin: 0; font-size: 20px; letter-spacing: 0.4px; }
  .brand p { margin: 0; font-size: 12.5px; color: var(--muted); }
  .head-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  a.link {
    color: #c4b5fd; text-decoration: none; font-size: 13px; padding: 7px 12px;
    border: 1px solid var(--border); border-radius: 10px; background: var(--panel-2);
  }
  a.link:hover { border-color: rgba(124, 92, 255, 0.55); }
  .card {
    background: var(--panel); border: 1px solid var(--border); border-radius: 18px;
    padding: 20px 22px; margin-bottom: 16px; backdrop-filter: blur(14px);
    box-shadow: 0 18px 50px rgba(0, 0, 0, 0.24);
  }
  .card h2 { margin: 0 0 4px; font-size: 16px; display: flex; align-items: center; gap: 8px; }
  .step {
    display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 50%;
    font-size: 12px; font-weight: 700; background: rgba(124, 92, 255, 0.24); color: #ddd6fe;
  }
  .card .sub { color: var(--muted); font-size: 13px; margin: 0 0 14px; }
  .hint { color: var(--muted); font-size: 12.5px; }
  .path { color: var(--faint); font-size: 11.5px; word-break: break-all; margin-top: 2px; }
  .pill {
    display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px;
    font-size: 12px; font-weight: 600; border: 1px solid var(--border); background: var(--panel-2);
  }
  .pill.on { color: #a7f3d0; border-color: rgba(52, 211, 153, 0.4); background: rgba(52, 211, 153, 0.12); }
  .pill.off { color: var(--muted); }
  .pill.warn { color: #fde68a; border-color: rgba(251, 191, 36, 0.35); background: rgba(251, 191, 36, 0.1); }
  .agent-row, .misc-row {
    display: flex; align-items: center; justify-content: space-between; gap: 14px;
    padding: 12px 0; border-top: 1px solid var(--border);
  }
  .agent-row:first-child, .misc-row:first-child { border-top: none; padding-top: 2px; }
  .agent-name { font-size: 14.5px; font-weight: 600; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .misc-info { min-width: 0; }
  .misc-title { font-size: 14px; font-weight: 600; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .status-line {
    font-size: 13px; color: var(--muted); background: rgba(148, 163, 184, 0.07);
    border: 1px solid var(--border); border-radius: 11px; padding: 9px 12px; margin-bottom: 12px;
    word-break: break-word;
  }
  .status-line b { color: var(--text); font-weight: 600; }
  .presets { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
  button {
    font: inherit; font-size: 13px; font-weight: 600; color: var(--text);
    background: var(--panel-2); border: 1px solid var(--border);
    padding: 8px 14px; border-radius: 11px; cursor: pointer;
    transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease;
  }
  button:hover:not(:disabled) { background: rgba(124, 92, 255, 0.2); border-color: rgba(124, 92, 255, 0.5); }
  button:active:not(:disabled) { transform: translateY(1px); }
  button:disabled { opacity: 0.45; cursor: not-allowed; }
  button.primary { background: linear-gradient(135deg, rgba(124, 92, 255, 0.92), rgba(34, 211, 238, 0.78)); border-color: transparent; }
  button.ghost { background: transparent; }
  button.chip { padding: 5px 11px; font-size: 12px; font-weight: 500; border-radius: 999px; }
  .btn-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 14px; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .grid3 { display: grid; grid-template-columns: 1.4fr 1.4fr 0.8fr; gap: 12px; }
  .field { display: flex; flex-direction: column; gap: 5px; margin-bottom: 10px; }
  .field label { font-size: 12px; color: var(--muted); font-weight: 600; }
  .field input, .field select {
    font: inherit; font-size: 13.5px; color: var(--text); background: rgba(10, 14, 26, 0.62);
    border: 1px solid var(--border); border-radius: 10px; padding: 9px 11px; outline: none; width: 100%;
  }
  .field input:focus, .field select:focus { border-color: rgba(124, 92, 255, 0.65); }
  .field input::placeholder { color: var(--faint); }
  .field select option { background: #141b2e; color: #e8edf9; }
  .check { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); margin: 2px 0 4px; cursor: pointer; }
  .check input { width: 15px; height: 15px; accent-color: var(--accent); }
  .hidden { display: none !important; }
  .note { font-size: 12px; color: var(--faint); margin-top: 8px; }
  .big-test { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .big-test button { padding: 11px 20px; font-size: 14px; }
  footer { text-align: center; color: var(--faint); font-size: 12px; margin-top: 22px; word-break: break-all; }
  #toast {
    position: fixed; right: 22px; bottom: 22px; max-width: 420px; z-index: 20;
    padding: 11px 15px; border-radius: 12px; font-size: 13px; line-height: 1.5;
    background: #1b2438; border: 1px solid var(--border); box-shadow: 0 14px 40px rgba(0,0,0,0.4);
    opacity: 0; transform: translateY(8px); transition: opacity 0.2s ease, transform 0.2s ease; pointer-events: none;
    white-space: pre-wrap; word-break: break-word;
  }
  #toast.show { opacity: 1; transform: translateY(0); }
  #toast.ok { border-color: rgba(52, 211, 153, 0.45); color: #c7f9e4; }
  #toast.err { border-color: rgba(248, 113, 113, 0.5); color: #fecaca; }
  #toast.info { border-color: rgba(124, 92, 255, 0.5); color: #e0dcff; }
  #tokenBanner {
    background: rgba(248, 113, 113, 0.14); border: 1px solid rgba(248, 113, 113, 0.4);
    color: #fecaca; border-radius: 12px; padding: 10px 14px; font-size: 13px; margin-bottom: 14px;
  }
  @media (max-width: 720px) {
    body { padding: 16px 12px 40px; }
    .card { padding: 16px; }
    .grid2, .grid3 { grid-template-columns: 1fr; }
    .agent-row, .misc-row { align-items: flex-start; flex-direction: column; }
  }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="brand">
      <div class="logo">🎧</div>
      <div>
        <h1>Earful 设置</h1>
        <p>点几下完成配置，不用记命令；改完即时生效</p>
      </div>
    </div>
    <div class="head-actions">
      <a class="link" id="hudLink" href="/">打开字幕面板</a>
      <button id="btnRefresh" class="ghost">刷新状态</button>
    </div>
  </header>

  <div id="tokenBanner" class="hidden">缺少访问令牌：请通过命令 <b>earful setup</b> 打开的链接进入本页面。</div>

  <section class="card">
    <h2><span class="step">1</span>接入你的 Agent</h2>
    <p class="sub">接入后，在对应工具里正常提问，回答结束就会自动讲给你听。随时可以断开，原配置有备份。</p>
    <div id="agentsBox"></div>
  </section>

  <section class="card">
    <h2><span class="step">2</span>大模型（把回答改写成老师风格讲稿）</h2>
    <p class="sub">任何 OpenAI 兼容接口都可以；不配置也能用，但只会直接朗读要点。</p>
    <div class="status-line" id="llmStatus">加载中…</div>
    <div class="presets">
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
    <div class="btn-row">
      <button class="primary" id="btnSaveLlm">保存大模型设置</button>
      <button id="btnTestLlm">测试连接</button>
      <button class="ghost hidden" id="btnClearLlmKey">清除已保存的 Key</button>
    </div>
    <div class="note">Key 只保存在本机 ~/.earful/config.json（权限 600），不会上传到任何 Earful 服务器。</div>
  </section>

  <section class="card">
    <h2><span class="step">3</span>语音</h2>
    <p class="sub">默认是免费的 Edge 神经网络语音；也可以换成系统语音、OpenAI TTS 或 Azure 官方语音。</p>
    <div class="grid2">
      <div class="field">
        <label for="ttsProvider">语音引擎</label>
        <select id="ttsProvider">
          <option value="auto">auto · Edge 神经网络语音（推荐，失败自动退回系统语音）</option>
          <option value="edge">edge · 只用 Edge 神经网络语音</option>
          <option value="system">system · 只用本机系统语音（离线）</option>
          <option value="openai">openai · OpenAI 兼容 TTS（需要 Key）</option>
          <option value="azure">azure · Azure 官方语音（需要 Key + 区域）</option>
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

    <div class="status-line hidden" id="ttsSystemNote">系统语音（say / SAPI / spd-say）不支持在网页里试听；保存后点底部「说一句试试」即可用本机语音播放。</div>

    <div class="btn-row">
      <button class="primary" id="btnSaveTts">保存语音设置</button>
      <button id="btnPreview">🔈 试听当前音色</button>
      <button class="ghost hidden" id="btnClearTtsKey">清除已保存的 TTS Key</button>
    </div>
    <div class="note" id="ttsHint">提示：修改音色后先「保存语音设置」再试听；任何在线语音失败都会自动退回系统语音，不会静音。</div>
  </section>

  <section class="card">
    <h2><span class="step">4</span>启动与便利功能</h2>
    <div class="misc-row">
      <div class="misc-info">
        <div class="misc-title">登录自启 <span class="pill off" id="autostartPill">—</span></div>
        <div class="hint" id="autostartDetail">登录电脑后自动启动守护进程和菜单栏助手</div>
      </div>
      <button id="btnAutostart">开启</button>
    </div>
    <div class="misc-row">
      <div class="misc-info">
        <div class="misc-title">菜单栏 / 托盘助手 <span class="pill off" id="trayPill">—</span></div>
        <div class="hint" id="trayDetail">全局热键（macOS ⌥⇧S / Windows Ctrl+Alt+S）讲解剪贴板，菜单里控制播放</div>
      </div>
      <button id="btnTray">启动</button>
    </div>
    <div class="misc-row">
      <div class="misc-info">
        <div class="misc-title">自动讲解复制的回答 <span class="pill off" id="clipboardPill">—</span></div>
        <div class="hint" id="clipboardDetail">复制一段够长的文本（默认 ≥ 120 字）就自动讲解</div>
      </div>
      <button id="btnClipboard">开启</button>
    </div>
  </section>

  <section class="card">
    <h2><span class="step">5</span>试一下</h2>
    <p class="sub">用当前配置讲一句话，确认大模型和语音都正常。之后在 Orca / Claude Code / Codex 里照常提问就行。</p>
    <div class="big-test">
      <button class="primary" id="btnTestSpeak">🔊 说一句试试</button>
      <a class="link" id="hudLink2" href="/">打开同步字幕面板</a>
    </div>
  </section>

  <footer id="footer">Earful</footer>
</div>
<div id="toast"></div>

<script>
(function () {
  var token = new URLSearchParams(location.search).get('token') || '';
  var S = null;
  var audioEl = null;
  var previewUrl = null;
  var toastTimer = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg, kind) {
    var el = $('toast');
    el.textContent = msg;
    el.className = 'show ' + (kind || 'info');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = ''; }, kind === 'err' ? 8000 : 4500);
  }
  function api(path, body) {
    var opts = { method: body === undefined ? 'GET' : 'POST', headers: { 'x-earful-token': token } };
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    return fetch(path, opts).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        if (r.ok && j && j.ok !== false) return j;
        var msg = (j && (j.error || (j.errors && j.errors[0]))) || ('请求失败（HTTP ' + r.status + '）');
        var e = new Error(msg);
        throw e;
      });
    });
  }
  function busy(btn, on, text) {
    if (!btn) return;
    if (on) { btn.dataset.old = btn.textContent; btn.textContent = text || '处理中…'; btn.disabled = true; }
    else { btn.textContent = btn.dataset.old || btn.textContent; btn.disabled = false; }
  }

  // ---------------------------------------------------------------- agents

  function renderAgents() {
    var box = $('agentsBox');
    box.innerHTML = '';
    S.agents.forEach(function (a) {
      var row = document.createElement('div');
      row.className = 'agent-row';
      var info = document.createElement('div');
      info.className = 'misc-info';
      info.innerHTML = '<div class="agent-name">' + esc(a.name) +
        ' <span class="pill ' + (a.enabled ? 'on' : 'off') + '">' + (a.enabled ? '已接入' : '未接入') + '</span>' +
        (a.id === 'orca' && !a.available ? ' <span class="pill warn">未找到 orca</span>' : '') +
        '</div><div class="hint">' + esc(a.detail) + '</div>' +
        (a.configPath ? '<div class="path">' + esc(a.configPath) + '</div>' : '');
      var btn = document.createElement('button');
      btn.className = a.enabled ? 'ghost' : 'primary';
      btn.textContent = a.enabled ? '断开' : '接入';
      btn.addEventListener('click', function () {
        busy(btn, true, a.enabled ? '断开中…' : '接入中…');
        api('/api/setup/agent', { agent: a.id, enabled: !a.enabled })
          .then(function (res) { toast(res.message || '已更新', 'ok'); applyStatus(res.status); })
          .catch(function (err) { toast(err.message, 'err'); busy(btn, false); });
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
    else statusText = '当前：' + l.model + ' @ ' + l.baseUrl + ' · Key ' + l.keyMasked;
    $('llmStatus').textContent = statusText;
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
      if (!silent) toast('大模型设置已保存，即时生效', 'ok');
      return true;
    }).catch(function (err) { toast(err.message, 'err'); return false; });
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
      : '提示：修改音色后先「保存语音设置」再试听；任何在线语音失败都会自动退回系统语音，不会静音。';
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
      if (!silent) toast('语音设置已保存，即时生效', 'ok');
      return true;
    }).catch(function (err) { toast(err.message, 'err'); return false; });
  }

  function previewTts() {
    var btn = $('btnPreview');
    busy(btn, true, '正在生成试听…');
    saveTts(true).then(function (ok) {
      if (!ok) return;
      if ($('ttsProvider').value === 'system') { toast('系统语音无法在网页里试听，保存后点底部「说一句试试」', 'info'); return; }
      return fetch('/api/setup/tts-preview', {
        method: 'POST',
        headers: { 'x-earful-token': token, 'Content-Type': 'application/json' },
        body: '{}'
      }).then(function (r) {
        var ct = r.headers.get('content-type') || '';
        if (!r.ok || ct.indexOf('json') >= 0) {
          return r.json().then(function (j) { throw new Error((j && j.error) || '试听失败'); }, function () { throw new Error('试听失败（HTTP ' + r.status + '）'); });
        }
        return r.blob();
      }).then(function (blob) {
        if (previewUrl) { try { URL.revokeObjectURL(previewUrl); } catch (e) {} }
        previewUrl = URL.createObjectURL(blob);
        if (!audioEl) audioEl = new Audio();
        audioEl.src = previewUrl;
        toast('正在试听…', 'ok');
        var playing = audioEl.play();
        if (playing && playing.catch) playing.catch(function () { toast('试听音频已生成，但浏览器阻止了自动播放，请再点一次试听', 'info'); });
      });
    }).catch(function (err) { toast(err.message, 'err'); }).then(function () { busy(btn, false); });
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
      : '全局热键（macOS ⌥⇧S / Windows Ctrl+Alt+S）讲解剪贴板；菜单里可暂停、跳过、重听、打开字幕面板';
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
      .catch(function (err) { toast(err.message, 'err'); });
  }

  // ---------------------------------------------------------------- events

  document.querySelectorAll('[data-preset]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var key = btn.getAttribute('data-preset');
      var preset = LLM_PRESETS[key];
      if (!preset) { $('llmBase').focus(); toast('填写任意 OpenAI 兼容接口的 Base URL、模型和 Key 即可', 'info'); return; }
      $('llmBase').value = preset.baseUrl;
      $('llmModel').value = preset.model;
      if (key === 'ollama' && !$('llmKey').value.trim()) {
        $('llmKey').value = 'ollama';
        toast('Ollama 本地模型不需要真实 Key，已填入占位值 ollama', 'info');
      }
      $('llmKey').focus();
    });
  });

  $('btnRefresh').addEventListener('click', function () { loadStatus().then(function () { toast('状态已刷新', 'ok'); }); });

  $('btnSaveLlm').addEventListener('click', function () {
    var btn = this; busy(btn, true, '保存中…'); saveLlm(false).then(function () { busy(btn, false); });
  });
  $('btnTestLlm').addEventListener('click', function () {
    var btn = this; busy(btn, true, '测试中…');
    saveLlm(true).then(function (ok) {
      if (!ok) return;
      return api('/api/setup/llm-test', {}).then(function (res) { toast(res.message || '连接成功', 'ok'); });
    }).catch(function (err) { toast(err.message, 'err'); }).then(function () { busy(btn, false); });
  });
  $('btnClearLlmKey').addEventListener('click', function () {
    api('/api/setup/config', { llm: { clearApiKey: true } }).then(function (res) { applyStatus(res.status); toast('已清除大模型 Key', 'ok'); })
      .catch(function (err) { toast(err.message, 'err'); });
  });

  $('ttsProvider').addEventListener('change', function () {
    updateTtsVisibility();
    var p = this.value;
    if (p === 'openai') {
      if (!$('ttsOpenaiVoice').value.trim() || /Neural$/i.test($('ttsOpenaiVoice').value)) $('ttsOpenaiVoice').value = 'alloy';
    } else if (p === 'azure') {
      if (!$('ttsAzureVoice').value.trim() || !/Neural$/i.test($('ttsAzureVoice').value)) $('ttsAzureVoice').value = $('ttsVoice').value || 'zh-CN-XiaoxiaoNeural';
    }
  });
  $('btnSaveTts').addEventListener('click', function () {
    var btn = this; busy(btn, true, '保存中…'); saveTts(false).then(function () { busy(btn, false); });
  });
  $('btnPreview').addEventListener('click', previewTts);
  $('btnClearTtsKey').addEventListener('click', function () {
    api('/api/setup/config', { tts: { clearApiKey: true } }).then(function (res) { applyStatus(res.status); toast('已清除 TTS Key', 'ok'); })
      .catch(function (err) { toast(err.message, 'err'); });
  });

  $('btnAutostart').addEventListener('click', function () {
    var btn = this; var target = !S.autostart.enabled; busy(btn, true, '处理中…');
    api('/api/setup/autostart', { enabled: target }).then(function (res) { toast(res.message || '已更新', 'ok'); applyStatus(res.status); })
      .catch(function (err) { toast(err.message, 'err'); busy(btn, false); });
  });
  $('btnTray').addEventListener('click', function () {
    var btn = this; var action = S.tray.running ? 'stop' : 'start'; busy(btn, true, action === 'start' ? '启动中…' : '处理中…');
    api('/api/setup/tray', { action: action }).then(function (res) { toast(res.message || '已更新', 'ok'); applyStatus(res.status); })
      .catch(function (err) { toast(err.message, 'err'); busy(btn, false); });
  });
  $('btnClipboard').addEventListener('click', function () {
    var btn = this; var target = !S.clipboard.watch; busy(btn, true, '处理中…');
    api('/api/setup/config', { clipboard: { watch: target } }).then(function (res) {
      applyStatus(res.status); toast(target ? '已开启：复制长文本后会自动讲解' : '已关闭自动讲解', 'ok');
    }).catch(function (err) { toast(err.message, 'err'); busy(btn, false); });
  });

  $('btnTestSpeak').addEventListener('click', function () {
    var btn = this; busy(btn, true, '正在开始…');
    api('/api/setup/test', {}).then(function () { toast('已开始讲解，注意听声音；也可以打开字幕面板查看', 'ok'); })
      .catch(function (err) { toast(err.message, 'err'); }).then(function () { busy(btn, false); });
  });

  $('llmKey').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('btnSaveLlm').click(); });
  $('ttsKey').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('btnSaveTts').click(); });

  function init() {
    $('hudLink').href = '/?token=' + encodeURIComponent(token);
    $('hudLink2').href = '/?token=' + encodeURIComponent(token);
    if (!token) {
      $('tokenBanner').classList.remove('hidden');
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
