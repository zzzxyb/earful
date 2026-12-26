export const HUD_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Earful · 把 AI 的回答讲给你听</title>
<style>
  :root {
    --bg: #0a0e1a;
    --panel: rgba(20, 27, 46, 0.82);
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
    line-height: 1.65;
    padding: 26px 22px 40px;
  }
  .wrap { max-width: 1120px; margin: 0 auto; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 18px; flex-wrap: wrap; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .logo {
    width: 40px; height: 40px; border-radius: 12px;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    display: grid; place-items: center; font-size: 20px;
    box-shadow: 0 8px 26px rgba(124, 92, 255, 0.35);
  }
  .brand h1 { margin: 0; font-size: 19px; letter-spacing: 0.4px; }
  .brand p { margin: 0; font-size: 12px; color: var(--muted); }
  .status-row { display: flex; align-items: center; gap: 10px; }
  .pill {
    display: inline-flex; align-items: center; gap: 8px;
    padding: 6px 14px; border-radius: 999px; font-size: 13px; font-weight: 600;
    background: var(--panel-2); border: 1px solid var(--border);
  }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--faint); }
  .dot.live { background: var(--green); box-shadow: 0 0 0 4px rgba(52, 211, 153, 0.16); }
  .pill[data-status="speaking"] .dot, .pill[data-status="summarizing"] .dot { background: var(--accent-2); box-shadow: 0 0 0 4px rgba(34, 211, 238, 0.16); animation: pulse 1.6s infinite; }
  .pill[data-status="paused"] .dot { background: var(--amber); }
  .pill[data-status="done"] .dot { background: var(--green); }
  .pill[data-status="error"] .dot { background: var(--red); }
  .pill[data-status="cancelled"] .dot { background: var(--faint); }
  @keyframes pulse { 50% { opacity: 0.45; } }
  .conn { font-size: 12px; color: var(--faint); }
  .conn.on { color: var(--green); }
  a.settings-link {
    font-size: 12.5px; color: #c4b5fd; text-decoration: none; padding: 6px 11px;
    border-radius: 10px; border: 1px solid var(--border); background: var(--panel-2);
  }
  a.settings-link:hover { border-color: rgba(124, 92, 255, 0.55); }

  .layout { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 18px; align-items: start; }
  .card {
    background: var(--panel); border: 1px solid var(--border); border-radius: 18px;
    backdrop-filter: blur(14px); box-shadow: 0 18px 50px rgba(0, 0, 0, 0.28);
  }
  .main { padding: 22px 24px; min-height: 440px; display: flex; flex-direction: column; gap: 16px; }
  .composer {
    display: flex; flex-direction: column; gap: 8px; padding: 12px;
    border-radius: 14px; background: rgba(148, 163, 184, 0.06); border: 1px solid var(--border);
  }
  .composer textarea, .composer input {
    font: inherit; color: var(--text); background: rgba(10, 14, 26, 0.6);
    border: 1px solid var(--border); border-radius: 10px; padding: 9px 12px; outline: none;
  }
  .composer textarea { width: 100%; min-height: 68px; max-height: 180px; resize: vertical; font-size: 14px; line-height: 1.6; }
  .composer input { flex: 1; min-width: 0; font-size: 13px; }
  .composer textarea:focus, .composer input:focus { border-color: rgba(124, 92, 255, 0.65); }
  .composer textarea::placeholder, .composer input::placeholder { color: var(--faint); }
  .composer-row { display: flex; gap: 8px; align-items: center; }
  .meta { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 12px; color: var(--muted); }
  .tag { padding: 3px 10px; border-radius: 999px; background: rgba(124, 92, 255, 0.16); color: #c4b5fd; font-weight: 600; letter-spacing: 0.2px; }
  .tag.tts { background: rgba(34, 211, 238, 0.12); color: #67e8f9; }
  .question { font-size: 14px; color: var(--muted); border-left: 3px solid rgba(124, 92, 255, 0.6); padding-left: 12px; }
  .question b { color: #cbd5f5; font-weight: 600; }
  .script {
    font-size: 17px; line-height: 1.9; color: var(--text); white-space: pre-wrap; word-break: break-word;
    flex: 1; min-height: 120px; max-height: 300px; overflow-y: auto; padding-right: 4px;
  }
  .script.empty { color: var(--faint); font-size: 15px; }
  .chunks { display: flex; flex-direction: column; gap: 8px; max-height: 250px; overflow-y: auto; padding-right: 4px; }
  .chunk {
    display: flex; gap: 10px; align-items: flex-start;
    padding: 9px 12px; border-radius: 12px; border: 1px solid transparent;
    background: rgba(148, 163, 184, 0.06); font-size: 14px; color: var(--muted);
    transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;
  }
  .chunk .idx { font-size: 11px; color: var(--faint); min-width: 18px; padding-top: 2px; font-variant-numeric: tabular-nums; }
  .chunk.speaking { background: rgba(124, 92, 255, 0.16); border-color: rgba(124, 92, 255, 0.5); color: #f1f5ff; }
  .chunk.done { color: #b6c2dd; }
  .chunk.skipped { opacity: 0.45; text-decoration: line-through; }
  .controls { display: flex; flex-wrap: wrap; gap: 10px; padding-top: 14px; border-top: 1px solid var(--border); }
  button {
    font: inherit; font-size: 13px; font-weight: 600; color: var(--text);
    background: var(--panel-2); border: 1px solid var(--border);
    padding: 8px 14px; border-radius: 11px; cursor: pointer;
    transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease;
  }
  button:hover:not(:disabled) { background: rgba(124, 92, 255, 0.2); border-color: rgba(124, 92, 255, 0.5); }
  button:active:not(:disabled) { transform: translateY(1px); }
  button:disabled { opacity: 0.4; cursor: not-allowed; }
  button.primary { background: linear-gradient(135deg, rgba(124, 92, 255, 0.9), rgba(34, 211, 238, 0.75)); border-color: transparent; }
  .notice {
    display: none; font-size: 13px; padding: 10px 12px; border-radius: 11px;
    background: rgba(251, 191, 36, 0.1); border: 1px solid rgba(251, 191, 36, 0.3); color: #fde68a;
  }
  .notice.show { display: block; }

  .side { padding: 18px 18px 12px; }
  .side h2 { margin: 0 0 12px; font-size: 13px; color: var(--muted); font-weight: 600; letter-spacing: 0.6px; }
  .recent { display: flex; flex-direction: column; gap: 8px; max-height: 520px; overflow-y: auto; }
  .recent-item { padding: 10px 12px; border-radius: 12px; background: rgba(148, 163, 184, 0.06); border: 1px solid transparent; }
  .recent-item .top { display: flex; justify-content: space-between; gap: 8px; font-size: 11px; color: var(--faint); margin-bottom: 4px; }
  .recent-item .txt { font-size: 13px; color: #c7d2ea; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .empty-side { font-size: 13px; color: var(--faint); }
  @media (max-width: 880px) {
    .layout { grid-template-columns: 1fr; }
    body { padding: 16px 12px 30px; }
    .main { padding: 16px; }
  }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="brand">
      <div class="logo">🎧</div>
      <div>
        <h1>Earful</h1>
        <p>把任何 AI 的长回答，讲成老师上课</p>
      </div>
    </div>
    <div class="status-row">
      <span class="conn" id="conn">连接中…</span>
      <span class="pill" id="statusPill" data-status="idle"><span class="dot"></span><span id="statusText">空闲</span></span>
      <a class="settings-link" id="settingsLink" href="/setup">⚙ 设置</a>
    </div>
  </header>

  <div class="layout">
    <section class="card main">
      <div class="composer">
        <textarea id="pasteBox" placeholder="粘贴一段 AI 回答，点「讲给我听」…（Ctrl / ⌘ + Enter 提交）"></textarea>
        <div class="composer-row">
          <input id="questionInput" placeholder="原始问题（可选，能让讲解更准）" />
          <button class="primary" id="btnSpeakPasted">▶ 讲给我听</button>
        </div>
      </div>
      <div class="meta">
        <span class="tag" id="sourceTag">等待讲解</span>
        <span class="tag tts" id="ttsTag" style="display:none"></span>
        <span id="timeText"></span>
      </div>
      <div class="question" id="questionBox" style="display:none"></div>
      <div class="script empty" id="scriptBox">粘贴一段 AI 回答，或等 agent 回答完，我会自动开口讲给你听。</div>
      <div class="notice" id="notice"></div>
      <div class="chunks" id="chunks"></div>
      <div class="controls">
        <button class="primary" id="btnPause" disabled>⏸ 暂停</button>
        <button id="btnSkip" disabled>⏭ 下一句</button>
        <button id="btnStop" disabled>⏹ 停止</button>
        <button id="btnReplay" disabled>🔁 再听一遍</button>
      </div>
    </section>

    <aside class="card side">
      <h2>最近讲解</h2>
      <div class="recent" id="recentBox"><div class="empty-side">还没有记录</div></div>
    </aside>
  </div>
</div>

<script>
(function () {
  var token = new URLSearchParams(location.search).get('token') || '';
  var settingsLink = document.getElementById('settingsLink');
  if (settingsLink) settingsLink.href = '/setup?token=' + encodeURIComponent(token);
  var current = null;
  var recent = [];
  var noticeTimer = null;

  function $(id) { return document.getElementById(id); }
  var STATUS_LABEL = {
    idle: '空闲', starting: '准备中', summarizing: '生成讲解稿', speaking: '正在讲解',
    paused: '已暂停', done: '讲完了', error: '出错了', cancelled: '已停止'
  };
  var TTS_LABEL = {
    edge: 'Edge 神经网络语音', openai: 'OpenAI TTS', azure: 'Azure 语音', system: '系统语音'
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function isActive(status) {
    return status === 'starting' || status === 'summarizing' || status === 'speaking' || status === 'paused';
  }

  function renderStatus() {
    var status = current ? current.status : 'idle';
    $('statusPill').setAttribute('data-status', status);
    $('statusText').textContent = STATUS_LABEL[status] || status;
    var active = current && isActive(status);
    $('btnPause').disabled = !active;
    $('btnPause').textContent = status === 'paused' ? '▶ 继续' : '⏸ 暂停';
    $('btnSkip').disabled = !(active && (status === 'speaking' || status === 'paused'));
    $('btnStop').disabled = !active;
    $('btnReplay').disabled = !current;
  }

  function renderMeta() {
    var src = $('sourceTag');
    var tts = $('ttsTag');
    var q = $('questionBox');
    if (!current) {
      src.textContent = '等待讲解';
      tts.style.display = 'none';
      q.style.display = 'none';
      return;
    }
    src.textContent = current.source || 'cli';
    if (current.tts) {
      tts.style.display = '';
      tts.textContent = TTS_LABEL[current.tts] || current.tts;
    } else {
      tts.style.display = 'none';
    }
    if (current.question) {
      q.style.display = '';
      q.innerHTML = '<b>你问的：</b>' + esc(current.question);
    } else {
      q.style.display = 'none';
    }
  }

  function renderScript() {
    var box = $('scriptBox');
    var text = current ? (current.script || '') : '';
    if (text) {
      box.classList.remove('empty');
      box.textContent = text;
    } else {
      box.classList.add('empty');
      box.textContent = current ? '正在组织讲解稿…' : '粘贴一段 AI 回答，或等 agent 回答完，我会自动开口讲给你听。';
    }
    box.scrollTop = box.scrollHeight;
  }

  function renderChunks() {
    var box = $('chunks');
    var chunks = current && current.chunks ? current.chunks : [];
    if (!chunks.length) { box.innerHTML = ''; return; }
    var html = '';
    for (var i = 0; i < chunks.length; i++) {
      var c = chunks[i];
      html += '<div class="chunk ' + esc(c.state || 'pending') + '" data-seq="' + c.seq + '">' +
        '<span class="idx">' + (c.seq + 1) + '</span><span>' + esc(c.text) + '</span></div>';
    }
    box.innerHTML = html;
    var speaking = box.querySelector('.chunk.speaking');
    if (speaking && speaking.scrollIntoView) {
      speaking.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  function renderRecent() {
    var box = $('recentBox');
    if (!recent.length) {
      box.innerHTML = '<div class="empty-side">还没有记录</div>';
      return;
    }
    var html = '';
    for (var i = recent.length - 1; i >= 0; i--) {
      var r = recent[i];
      var title = r.question || r.script || '（无标题）';
      var time = new Date(r.startedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
      html += '<div class="recent-item"><div class="top"><span>' + esc(r.source || 'cli') + '</span><span>' + esc(time) + '</span></div>' +
        '<div class="txt">' + esc(title) + '</div></div>';
    }
    box.innerHTML = html;
  }

  function renderAll() {
    renderStatus();
    renderMeta();
    renderScript();
    renderChunks();
    renderRecent();
  }

  function showNotice(message) {
    var el = $('notice');
    el.textContent = message;
    el.classList.add('show');
    if (noticeTimer) clearTimeout(noticeTimer);
    noticeTimer = setTimeout(function () { el.classList.remove('show'); }, 8000);
  }

  function setChunkState(seq, state) {
    if (!current || !current.chunks) return;
    for (var i = 0; i < current.chunks.length; i++) {
      if (current.chunks[i].seq === seq) { current.chunks[i].state = state; break; }
    }
  }

  function handle(ev) {
    if (!ev || !ev.type) return;
    switch (ev.type) {
      case 'snapshot':
        current = ev.current || null;
        recent = ev.recent || [];
        renderAll();
        break;
      case 'session:start':
        current = ev.session;
        current.script = '';
        current.chunks = [];
        renderAll();
        break;
      case 'script:delta':
        if (current && ev.sessionId === current.id) {
          current.script = (current.script || '') + ev.delta;
          renderScript();
        }
        break;
      case 'script:reset':
        if (current && ev.sessionId === current.id) { current.script = ''; renderScript(); }
        break;
      case 'chunk:add':
        if (current && ev.sessionId === current.id) {
          current.chunks.push({ seq: ev.seq, text: ev.text, state: 'pending' });
          renderChunks();
        }
        break;
      case 'chunk:start':
        if (current && ev.sessionId === current.id) { setChunkState(ev.seq, 'speaking'); renderChunks(); }
        break;
      case 'chunk:end':
        if (current && ev.sessionId === current.id) { setChunkState(ev.seq, 'done'); renderChunks(); }
        break;
      case 'chunk:skip':
        if (current && ev.sessionId === current.id) { setChunkState(ev.seq, 'skipped'); renderChunks(); }
        break;
      case 'status':
        if (current && ev.sessionId === current.id) { current.status = ev.status; renderStatus(); }
        break;
      case 'warning':
        showNotice(ev.message);
        break;
      case 'session:done':
        if (current && ev.sessionId === current.id) {
          current.status = 'done';
          if (ev.snapshot) current.chunks = ev.snapshot.chunks;
          renderStatus(); renderChunks();
        }
        refreshRecent();
        break;
      case 'session:error':
        if (current && ev.sessionId === current.id) {
          current.status = 'error'; renderStatus(); showNotice(ev.message);
        }
        break;
      case 'session:cancelled':
        if (current && ev.sessionId === current.id) { current.status = 'cancelled'; renderStatus(); }
        break;
    }
  }

  function refreshRecent() {
    fetch('/api/status', { headers: { 'x-earful-token': token } })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.ok) { recent = j.recent || []; renderRecent(); } })
      .catch(function () {});
  }

  function control(action) {
    fetch('/api/control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-earful-token': token },
      body: JSON.stringify({ action: action })
    }).catch(function () {});
  }

  $('btnPause').addEventListener('click', function () {
    control(current && current.status === 'paused' ? 'resume' : 'pause');
  });
  $('btnSkip').addEventListener('click', function () { control('skip'); });
  $('btnStop').addEventListener('click', function () { control('stop'); });
  $('btnReplay').addEventListener('click', function () { control('replay'); });

  function speakPasted() {
    var text = $('pasteBox').value.trim();
    if (!text) { showNotice('先粘贴一段 AI 回答内容。'); $('pasteBox').focus(); return; }
    var question = $('questionInput').value.trim();
    var button = $('btnSpeakPasted');
    button.disabled = true;
    fetch('/api/utterance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-earful-token': token },
      body: JSON.stringify({
        utterance: { answer: text, question: question || undefined, source: 'hud', force: true }
      })
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.ok) {
          showNotice(j.cached ? '命中上次的讲解缓存，马上重播。' : '已提交，开始讲解。');
        } else {
          showNotice('提交失败：' + (j && j.error ? j.error : '未知错误'));
        }
      })
      .catch(function () { showNotice('提交失败：无法连接守护进程。'); })
      .then(function () { button.disabled = false; });
  }
  $('btnSpeakPasted').addEventListener('click', speakPasted);
  $('pasteBox').addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); speakPasted(); }
  });
  $('questionInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); speakPasted(); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.code === 'Space' && !/INPUT|TEXTAREA|BUTTON/.test(document.activeElement.tagName)) {
      e.preventDefault();
      if (!$('btnPause').disabled) $('btnPause').click();
    }
  });

  function connect() {
    var es = new EventSource('/api/events?token=' + encodeURIComponent(token));
    es.onopen = function () {
      $('conn').textContent = '已连接'; $('conn').classList.add('on');
    };
    es.onerror = function () {
      $('conn').textContent = '重连中…'; $('conn').classList.remove('on');
    };
    es.onmessage = function (e) {
      try { handle(JSON.parse(e.data)); } catch (err) { /* ignore malformed event */ }
    };
  }
  connect();
})();
</script>
</body>
</html>
`;
