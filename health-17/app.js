/* 중1 보건 17차시 — 학생용 app.js (index.html 전용)
 * 구성: 유틸 → 저장소 → 실시간(학생용) → 라우터 → 홈/차시/랜덤/정보 → 활동 엔진 → 도움 모달
 */
(function () {
  'use strict';

  const D = window.MH17;
  const app = document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  /* ───────────────────────── 유틸 ───────────────────────── */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad2 = (n) => String(n).padStart(2, '0');
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function fmtClock(ts) {
    const d = ts instanceof Date ? ts : new Date(ts);
    if (isNaN(d.getTime())) return '';
    let h = d.getHours(); const m = pad2(d.getMinutes()); const ap = h < 12 ? '오전' : '오후'; h = h % 12 || 12;
    return ap + ' ' + h + ':' + m;
  }
  function fmtStamp(ts) {
    const d = ts instanceof Date ? ts : new Date(ts);
    if (isNaN(d.getTime())) return '';
    return pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function toast(msg) {
    const t = $('#toast'); if (!t) return;
    t.textContent = msg; t.classList.add('is-show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('is-show'), 2400);
  }
  const unitOf = (id) => D.units.find((u) => u.id === id) || D.units[0];
  const lessonOf = (no) => D.lessons.find((l) => l.no === no);
  const norm = (s) => String(s || '').replace(/\s+/g, '').replace(/[.!?~,·'"“”‘’()]/g, '').toLowerCase();

  /* ───────────────────────── 저장소 ───────────────────────── */
  const PREFIX = 'mh17:';
  function lsGet(key, def) { try { const raw = localStorage.getItem(PREFIX + key); return raw == null ? def : JSON.parse(raw); } catch (e) { return def; } }
  function lsSet(key, val) { try { localStorage.setItem(PREFIX + key, JSON.stringify(val)); } catch (e) {} }
  function settings() { return Object.assign({ big: false }, lsGet('settings', {})); }
  function saveSettings(s) { lsSet('settings', s); }
  function getLessonRec(n) {
    const r = lsGet('lesson:' + n, null) || {};
    return { done: !!r.done, stars: r.stars || 0, reflection: r.reflection || '', summary: r.summary || '', at: r.at || null, extra: r.extra || null };
  }
  function setLessonRec(n, rec) { lsSet('lesson:' + n, rec); }
  function patchLessonRec(n, patch) { setLessonRec(n, Object.assign(getLessonRec(n), patch)); }
  function countDoneLessons() { return D.lessons.filter((l) => getLessonRec(l.no).done).length; }
  function totalStars() { return D.lessons.reduce((a, l) => a + (getLessonRec(l.no).stars || 0), 0); }
  function resetLearning() {
    try {
      Object.keys(localStorage).forEach((k) => {
        if (k.indexOf(PREFIX + 'lesson:') === 0 || k === PREFIX + 'quizBest' || k.indexOf(PREFIX + 'sp:') === 0) localStorage.removeItem(k);
      });
    } catch (e) {}
  }

  let timers = [];
  let cleanups = [];
  function makeInterval(fn, ms) { const id = setInterval(fn, ms); timers.push(id); return id; }
  function clearTimers() {
    timers.forEach((id) => clearInterval(id)); timers = [];
    cleanups.forEach((fn) => { try { fn(); } catch (e) {} }); cleanups = [];
  }
  function onCleanup(fn) { cleanups.push(fn); }

  /* ───────────────────────── 실시간(학생용 · 비밀키 없음) ───────────────────────── */
  const RT_DEFAULTS = { room: '1-3' };
  const RT_BAD = ['시발', '씨발', 'ㅅㅂ', '병신', 'ㅂㅅ', '좆', '개새끼', '꺼져', '엿먹어', 'fuck', '섹스'];
  function rtCfg() {
    const conf = (window.MH17_CONFIG && typeof window.MH17_CONFIG === 'object') ? window.MH17_CONFIG : {};
    const local = lsGet('rt:cfg', {}) || {};
    return {
      url: String(local.url || conf.url || '').trim(),
      room: String(local.room || conf.room || RT_DEFAULTS.room).trim() || RT_DEFAULTS.room,
      nickname: local.nickname || '',
      autoApprove: !!local.autoApprove
    };
  }
  function rtSaveCfg(patch) { lsSet('rt:cfg', Object.assign({}, lsGet('rt:cfg', {}), patch)); }
  function rtCheck(text) {
    const s = String(text || ''); const low = s.toLowerCase();
    const hits = RT_BAD.filter((w) => low.indexOf(w) >= 0);
    if (/01[016789][- .]?\d{3,4}[- .]?\d{4}/.test(s)) hits.push('전화번호 패턴');
    if (/(https?:\/\/|www\.)/i.test(s)) hits.push('링크');
    if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(s)) hits.push('이메일 패턴');
    return hits;
  }
  function demoMsgs() { const l = lsGet('rt:demo', []); return Array.isArray(l) ? l : []; }
  function demoSave(list) { lsSet('rt:demo', list.slice(-500)); }

  async function rtPost(payload) {
    const cfg = rtCfg();
    const r = await fetch(cfg.url, {
      method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!j || !j.ok) throw new Error((j && j.error) || 'server');
    return j;
  }
  async function rtGet(params) {
    const cfg = rtCfg();
    let u; try { u = new URL(cfg.url); } catch (e) { throw new Error('bad-url'); }
    Object.keys(params).forEach((k) => { if (params[k] != null) u.searchParams.set(k, params[k]); });
    const r = await fetch(u.toString(), { method: 'GET', redirect: 'follow' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!j || !j.ok) throw new Error((j && j.error) || 'server');
    return j;
  }
  function rtIsLive() { return !!rtCfg().url; }
  function normalizeMsg(m) {
    const fw = Array.isArray(m.flagWords) ? m.flagWords : (Array.isArray(m.flagged) ? m.flagged : []);
    const checked = rtCheck((m.nickname || '') + ' ' + (m.message || ''));
    const words = fw.length ? fw : checked;
    return Object.assign({}, m, {
      kind: m.kind || 'kakao', status: m.status || 'pending', room: m.room || '',
      lesson: m.lesson == null ? null : Number(m.lesson),
      score: m.score == null || m.score === '' ? null : Number(m.score),
      flagged: !!(m.flagged === true || (m.flagWords && m.flagWords.length) || words.length), flagWords: words
    });
  }
  async function rtSubmit(opts) {
    const cfg = rtCfg();
    const lesson = opts.lesson, nickname = String(opts.nickname || '').trim(), message = String(opts.message || '').trim();
    const kind = opts.kind || 'kakao'; const score = opts.score == null ? null : opts.score;
    const hits = rtCheck(nickname + ' ' + message);
    if (cfg.url) {
      const j = await rtPost({ action: 'submit', room: cfg.room, lesson: lesson, nickname: nickname, message: message, kind: kind, score: score });
      const fw = Array.isArray(j.flagged) ? j.flagged : (j.flagged ? hits : []);
      return { id: j.id, status: j.status, flagged: !!(fw && fw.length), flagWords: fw };
    }
    const list = demoMsgs();
    let status = 'pending';
    if ((kind === 'rhythm' || kind === 'puzzle') && !hits.length) status = 'approved';
    if (cfg.autoApprove && !hits.length) status = 'approved';
    if (hits.length) status = 'pending';
    const item = {
      id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ts: new Date().toISOString(),
      room: cfg.room, lesson: lesson, nickname: nickname, message: message, status: status, kind: kind, score: score,
      flagged: hits.length > 0, flagWords: hits
    };
    list.push(item); demoSave(list);
    return { id: item.id, status: status, flagged: item.flagged, flagWords: hits };
  }
  async function rtFetchBoard(opts) {
    opts = opts || {}; const cfg = rtCfg();
    if (cfg.url) {
      const j = await rtGet({ action: 'board', room: cfg.room, lesson: opts.lesson == null ? '' : opts.lesson, kind: opts.kind || '' });
      return (j.messages || []).map(normalizeMsg).filter((m) => m.status === 'approved');
    }
    let list = demoMsgs().filter((m) => m.status === 'approved' && m.room === cfg.room);
    if (opts.lesson != null) list = list.filter((m) => Number(m.lesson) === Number(opts.lesson));
    if (opts.kind) list = list.filter((m) => (m.kind || 'kakao') === opts.kind);
    return list.map(normalizeMsg);
  }
  async function rtFetchTeam(lesson, team) {
    const cfg = rtCfg();
    if (cfg.url) { const j = await rtGet({ action: 'team', room: cfg.room, lesson: lesson, team: team }); return j.roles || []; }
    return (lsGet('pz:' + lesson + ':' + team, { roles: [] }).roles) || [];
  }
  async function rtPuzzleJoin(lesson, team, role) {
    const cfg = rtCfg();
    if (cfg.url) {
      await rtPost({ action: 'submit', room: cfg.room, lesson: lesson, nickname: team, message: 'ROLE:' + role, kind: 'puzzle' });
      return await rtFetchTeam(lesson, team);
    }
    const key = 'pz:' + lesson + ':' + team;
    const st = lsGet(key, { roles: [], cleared: false });
    if (st.roles.indexOf(role) < 0) st.roles.push(role);
    lsSet(key, st);
    return st.roles;
  }
  function pzDemoGet(lesson, team) { return lsGet('pz:' + lesson + ':' + team, { roles: [], cleared: false }); }
  function pzDemoSet(lesson, team, st) { lsSet('pz:' + lesson + ':' + team, st); }

  /* ───────────────────────── 라우터 ───────────────────────── */
  let ui = { filter: 'all' };
  let cur = null;

  function parseHash() {
    const raw = (location.hash || '').replace(/^#/, '');
    if (raw && raw.indexOf('/') < 0 && raw.indexOf('=') >= 0) {
      const p = {};
      raw.split('&').forEach((kv) => { const i = kv.indexOf('='); if (i > 0) p[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); });
      if (p.lesson) return { path: 'lesson', arg: p.lesson, lock: String(p.lock) === '1' || p.lock === 'true' };
      return { path: 'home', arg: '', lock: false };
    }
    const h = raw.replace(/^\/?/, '');
    const parts = h.split('/');
    const path = parts[0] || 'home';
    let arg = parts[1] || '';
    let lock = false;
    if (arg.indexOf('?') >= 0) { const q = arg.slice(arg.indexOf('?') + 1); arg = arg.slice(0, arg.indexOf('?')); if (/(?:^|&)lock=(1|true)/.test(q)) lock = true; }
    return { path: path, arg: arg, lock: lock };
  }
  function applySettings() {
    const s = settings();
    document.documentElement.classList.toggle('big', !!s.big);
    const b = $('#btn-big'); if (b) b.setAttribute('aria-pressed', String(!!s.big));
  }
  function updateNav(path) {
    $$('.mainnav a').forEach((a) => {
      const target = a.dataset.nav;
      const is = (target === 'home' && path === 'home') || (target === path);
      if (is) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  function render() {
    clearTimers();
    cur = null;
    const { path, arg, lock } = parseHash();
    const locked = path === 'lesson' && lock;
    document.documentElement.classList.toggle('locked', locked);
    applySettings();
    updateNav(path);
    window.scrollTo(0, 0);
    try {
      if (path === 'lesson') renderLesson(parseInt(arg, 10), locked);
      else if (path === 'random') renderRandom();
      else if (path === 'about') renderAbout();
      else renderHome();
    } catch (e) {
      app.innerHTML = '<div class="wrap"><div class="fb err">화면을 여는 중 문제가 생겼어요: ' + esc(e && e.message) + '</div></div>';
      console.error(e);
    }
  }

  /* ───────────────────────── 홈 ───────────────────────── */
  function lessonCardHTML(l) {
    const u = unitOf(l.unit); const rec = getLessonRec(l.no); const extras = (l.extras || []).length;
    return `<a class="lesson-card c-${u.color} ${rec.done ? 'is-done' : ''}" href="#/lesson/${l.no}" data-lesson="${l.no}">
      ${rec.done ? '<span class="done-ribbon">✅ 완료</span>' : ''}
      <div class="lc-head"><span class="lc-no">${pad2(l.no)}</span><span class="lc-unit">${u.num} ${esc(u.short)}</span></div>
      <h3 class="lc-title">${esc(l.title)}</h3>
      <p class="lc-sub">${esc(l.shortTitle)}</p>
      <div class="lc-foot">
        <span class="pill type-pill">${l.typeEmoji} ${esc(l.lessonType)}${extras ? ' · 협동/실시간' : ''}</span>
        ${rec.done ? `<span class="lc-done">⭐ ${rec.stars || 0} / 3</span>` : '<span class="lc-go">시작 →</span>'}
      </div>
    </a>`;
  }
  function roadmapHTML() {
    return D.lessons.filter((l) => ui.filter === 'all' || l.unit === ui.filter).map(lessonCardHTML).join('');
  }
  function renderHome() {
    const done = countDoneLessons(); const stars = totalStars(); const pct = Math.round((done / D.lessons.length) * 100);
    app.innerHTML = `<div class="wrap">
      <section class="hero">
        <div class="hero-copy">
          <p class="eyebrow">📘 지구문화사 「보건」 교과서 차례 기반 · 2022 개정 교육과정</p>
          <h1>중1 보건, <span>17차시</span> 탐험 🚀</h1>
          <p class="lead">개념 카드를 넘기고, 직접 해 보고, 카톡으로 답장하며 배우는 보건 수업. 오늘의 차시를 골라 시작해요!</p>
          <div class="hero-actions">
            <a class="btn sun" href="#/random">🎲 랜덤 복습 퀴즈 10문제</a>
            <a class="btn ghost" href="#/about">ℹ️ 앱 정보</a>
          </div>
        </div>
        <div class="progress-card" aria-label="학습 진행률">
          <div class="progress-big">완료 <b id="prog-count">${done}</b> / ${D.lessons.length}차시</div>
          <div class="progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span id="prog-fill" style="width:${pct}%"></span></div>
          <div class="stat-row">
            <span class="stat">⭐ <b id="star-count">${stars}</b> / ${D.lessons.length * 3}</span>
            <span class="stat">✅ 도장 <b id="stamp-count">${done}</b>개</span>
            <span class="stat">🧩 활동 <b>${D.lessons.length}</b>개 차시</span>
          </div>
          <div class="row-end">
            <span class="small muted">진행률 ${pct}% · 기록은 이 기기에 저장돼요.</span>
            <button type="button" class="btn ghost small" id="btn-reset">♻️ 학습 기록 초기화</button>
          </div>
          <div id="reset-confirm"></div>
        </div>
      </section>

      <div class="filter-row" role="tablist" aria-label="대단원 필터">
        <button type="button" class="chip ${ui.filter === 'all' ? 'is-active' : ''}" data-filter="all">전체 <span class="n">17</span></button>
        ${D.units.map((u) => { const n = D.lessons.filter((l) => l.unit === u.id).length; return `<button type="button" class="chip ${ui.filter === u.id ? 'is-active' : ''}" data-filter="${u.id}">${u.emoji} ${u.num} ${esc(u.short)} <span class="n">${n}</span></button>`; }).join('')}
      </div>

      <section class="roadmap" id="roadmap" aria-label="17차시 로드맵">${roadmapHTML()}</section>

      <p class="small muted" style="margin-top:18px;text-align:center">교과서 본문·도판은 인용하지 않았고, 2022 개정 교육과정 중학교 보건 성취기준에 맞춰 새로 쓴 학습 자료입니다. · v${esc(D.meta.version)}</p>
    </div>`;

    $$('.filter-row .chip').forEach((b) => b.addEventListener('click', () => {
      ui.filter = b.dataset.filter;
      $$('.filter-row .chip').forEach((x) => x.classList.toggle('is-active', x === b));
      $('#roadmap').innerHTML = roadmapHTML();
    }));
    $('#btn-reset').addEventListener('click', () => {
      const box = $('#reset-confirm');
      if (box.dataset.open === '1') { box.innerHTML = ''; box.dataset.open = ''; return; }
      box.dataset.open = '1';
      box.innerHTML = `<div class="fb err"><b>정말 모든 학습 기록을 지울까요?</b><br>도장·별·다짐·빙고·스펙트럼 기록이 지워지고 되돌릴 수 없어요.<br>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button type="button" class="btn danger small" id="reset-yes">🧹 모두 지우기</button><button type="button" class="btn ghost small" id="reset-no">취소</button></div></div>`;
      $('#reset-yes').addEventListener('click', () => { resetLearning(); toast('학습 기록을 모두 지웠어요'); render(); });
      $('#reset-no').addEventListener('click', () => { box.innerHTML = ''; box.dataset.open = ''; });
    });
  }

  /* ───────────────────────── 차시 화면 ───────────────────────── */
  function conceptCardHTML(c, i, total, plain) {
    return `<div class="concept-card">
      <div class="cc-top"><span class="cc-icon">${c.icon}</span>${plain ? '' : `<span class="pill cc-count">개념 카드 ${i + 1} / ${total}</span>`}</div>
      <h3 class="cc-title">${esc(c.title)}</h3>
      <p class="cc-body">${esc(c.body)}</p>
      <div class="cc-tip">💡 ${esc(c.tip)}</div>
    </div>`;
  }
  function lessonHTML(L, u, locked) {
    const prev = lessonOf(L.no - 1); const next = lessonOf(L.no + 1);
    return `<article class="lesson-view" data-lesson-view="${L.no}">
      ${locked ? '' : `<nav class="crumbs" aria-label="길찾기"><a href="#/">← 홈</a><span>›</span><span>${L.no}차시</span></nav>`}
      <header class="lesson-head c-${u.color}">
        <div class="tb-wrap"><span class="pill tb-badge" data-testid="tb-badge">📖 지구문화사 중학교 보건 — ${esc(L.tbBadge)}</span></div>
        <div class="lesson-badges">
          <span class="pill unit-pill">${u.num} · ${esc(u.short)}</span>
          <span class="pill page-pill">📑 교과서 차례 시작 쪽 ${esc(L.pages)}</span>
          <span class="pill">${L.typeEmoji} ${esc(L.lessonType)}</span>
        </div>
        <p class="lesson-no">${L.no}차시 · ${esc(L.block)}</p>
        <h1>${esc(L.title)}</h1>
        <p class="tb-path">${esc(L.textbookPath)}</p>
        <div class="standards">성취기준 ${L.standards.map((s) => `<code>${esc(s)}</code>`).join(' ')}</div>
      </header>

      <section class="goal-card" aria-label="오늘의 학습 목표"><span class="g-ico">🎯</span><div><small>오늘의 학습 목표</small>${esc(L.goal)}</div></section>

      <section class="lesson-section" aria-label="핵심 개념 카드">
        <h2 class="section-title">🃏 핵심 개념 카드 <span class="count" id="card-counter">1 / ${L.cards.length}</span></h2>
        <div class="card-viewport"><div class="card-track" id="card-track">${L.cards.map((c, i) => conceptCardHTML(c, i, L.cards.length)).join('')}</div></div>
        <div class="card-controls">
          <button type="button" class="card-btn" id="card-prev" aria-label="이전 카드">❮ 이전</button>
          <div class="dots" id="card-dots">${L.cards.map((_, i) => `<button type="button" class="dot ${i === 0 ? 'is-on' : ''}" data-dot="${i}" aria-label="${i + 1}번 카드"></button>`).join('')}</div>
          <button type="button" class="card-btn" id="card-next" aria-label="다음 카드">다음 ❯</button>
        </div>
        <div style="text-align:center"><button type="button" class="link-btn" id="card-expand" aria-expanded="false">전체 카드 펼쳐 보기</button></div>
        <div class="card-all" id="card-all" hidden>${L.cards.map((c) => conceptCardHTML(c, 0, L.cards.length, true)).join('')}</div>
      </section>

      <section class="activity-section" aria-label="오늘의 활동">
        <h2 class="section-title">⚡ 오늘의 활동 <span class="count">${L.typeEmoji} ${esc(L.lessonType)}</span></h2>
        <div id="activity-root"></div>
      </section>

      <div id="extras-root"></div>

      <section class="reflect-section" aria-label="나의 한 줄 다짐">
        <h2 class="section-title">✍️ 나의 한 줄 다짐</h2>
        <p class="reflect-prompt" id="reflect-prompt">${esc(L.reflect.prompt)}</p>
        <div class="chips" id="reflect-chips" style="margin-bottom:8px">${L.reflect.examples.map((e) => `<button type="button" class="chip-btn" data-text="${esc(e)}">${esc(e)}</button>`).join('')}</div>
        <textarea id="reflect-input" placeholder="여기에 한 줄로 적어요 (2자 이상)" maxlength="200" aria-label="나의 한 줄 다짐"></textarea>
        <div class="reflect-foot"><span>💡 예시를 눌러 바로 채워도 돼요.</span><span id="save-state">자동 저장</span></div>
      </section>

      <section class="stamp-section" id="stamp-section" aria-live="polite"></section>

      ${locked ? '' : `<nav class="lesson-pager" aria-label="차시 이동">
        ${prev ? `<a class="btn ghost small" href="#/lesson/${prev.no}">← ${prev.no}차시 · ${esc(prev.shortTitle)}</a>` : '<span></span>'}
        ${next ? `<a class="btn primary small" href="#/lesson/${next.no}">${next.no}차시 · ${esc(next.shortTitle)} →</a>` : '<a class="btn sun small" href="#/">🏠 홈으로</a>'}
      </nav>`}
    </article>`;
  }

  function renderLesson(n, locked) {
    const L = lessonOf(n);
    if (!L) { app.innerHTML = '<div class="wrap"><div class="fb err">없는 차시예요. <a href="#/">홈으로</a></div></div>'; return; }
    const u = unitOf(L.unit);
    const rec = getLessonRec(n);
    cur = { no: n, actResult: null, locked: !!locked };
    app.innerHTML = '<div class="wrap">' + lessonHTML(L, u, locked) + '</div>';

    mountCards(L);

    const ta = $('#reflect-input');
    ta.value = rec.reflection || '';
    ta.addEventListener('input', () => { patchLessonRec(n, { reflection: ta.value }); $('#save-state').textContent = '저장됨 ✓'; updateStampReady(); });
    $$('#reflect-chips .chip-btn').forEach((b) => b.addEventListener('click', () => { ta.value = b.dataset.text; ta.dispatchEvent(new Event('input')); ta.focus(); }));

    const finish = (res) => {
      const stars = res.stars != null ? res.stars : calcStars(res);
      cur.actResult = Object.assign({}, res, { stars: stars });
      updateStampReady();
    };
    mountActivity($('#activity-root'), L, finish);
    mountExtras(L);

    if (rec.done) renderStampDone(L, rec, locked);
    else {
      $('#stamp-section').innerHTML = `<button type="button" class="btn stamp-btn" id="btn-stamp" data-testid="btn-stamp" disabled>✅ 도장 찍기</button><p class="stamp-hint" id="stamp-hint">활동을 마치고 한 줄 다짐을 적으면 도장을 찍을 수 있어요.</p>`;
      $('#btn-stamp').addEventListener('click', () => doStamp(L));
      updateStampReady();
    }
  }

  function calcStars(r) {
    if (r.perfect) return 3;
    const ratio = r.total ? (r.score || 0) / r.total : 0;
    return ratio >= 0.6 ? 2 : 1;
  }
  function updateStampReady() {
    if (!cur) return;
    const rec = getLessonRec(cur.no);
    if (rec.done) return;
    const btn = $('#btn-stamp'); if (!btn) return;
    const text = (($('#reflect-input') || {}).value || '').trim();
    const hasAct = !!cur.actResult;
    const ready = hasAct && text.length >= 2;
    btn.disabled = !ready;
    const hint = $('#stamp-hint');
    if (hint) {
      if (ready) hint.textContent = '준비 완료! 도장을 찍어요 ⭐ ' + cur.actResult.stars + '개';
      else if (!hasAct && text.length < 2) hint.textContent = '활동을 마치고 한 줄 다짐을 적으면 도장을 찍을 수 있어요.';
      else if (!hasAct) hint.textContent = '활동을 마치면 도장을 찍을 수 있어요.';
      else hint.textContent = '한 줄 다짐을 2자 이상 적으면 도장을 찍을 수 있어요.';
    }
  }
  function doStamp(L) {
    if (!cur) return;
    const ta = $('#reflect-input');
    const text = (ta && ta.value ? ta.value : '').trim();
    if (!cur.actResult || text.length < 2) return;
    const rec = getLessonRec(L.no);
    const stars = cur.actResult.stars || 1;
    const newRec = Object.assign({}, rec, { done: true, stars: stars, reflection: text, at: Date.now(), summary: cur.actResult.summary || '' });
    setLessonRec(L.no, newRec);
    toast('도장 완성! ⭐ ' + stars + '개');
    renderStampDone(L, newRec, cur.locked);
    try { document.dispatchEvent(new CustomEvent('mh17:stamp', { detail: { no: L.no } })); } catch (e) {}
    const saveState = $('#save-state'); if (saveState) saveState.textContent = '도장 완료 ✓';
  }
  function renderStampDone(L, rec, locked) {
    const stars = rec.stars || 1;
    const actions = locked
      ? '<span class="pill" data-testid="locked-done">✅ 완료! 선생님께 화면을 보여 주세요</span>'
      : (L.no < 17 ? `<a class="btn primary small" href="#/lesson/${L.no + 1}">다음 차시 →</a>` : '<a class="btn sun small" href="#/">🏠 홈으로</a>') + '<a class="btn ghost small" href="#/">🏠 홈</a>';
    $('#stamp-section').innerHTML = `<div class="stamp" data-testid="stamp">완료<small>${L.no}차시</small></div>
      <div class="stars-big" data-testid="stars">${'⭐'.repeat(stars)}${'☆'.repeat(Math.max(0, 3 - stars))}</div>
      <p class="stamp-hint">${esc(rec.summary || '활동 완료!')}</p>
      <div class="stamp-actions">${actions}</div>`;
  }

  function mountCards(L) {
    let ci = 0; const total = L.cards.length;
    const track = $('#card-track'); const counter = $('#card-counter');
    const prev = $('#card-prev'), next = $('#card-next'); const dots = $$('#card-dots .dot');
    const update = () => {
      track.style.transform = 'translateX(' + (-ci * 100) + '%)';
      counter.textContent = (ci + 1) + ' / ' + total;
      prev.disabled = ci === 0; next.disabled = ci === total - 1;
      dots.forEach((d, i) => d.classList.toggle('is-on', i === ci));
    };
    prev.addEventListener('click', () => { if (ci > 0) { ci--; update(); } });
    next.addEventListener('click', () => { if (ci < total - 1) { ci++; update(); } });
    dots.forEach((d, i) => d.addEventListener('click', () => { ci = i; update(); }));
    $('#card-expand').addEventListener('click', () => {
      const all = $('#card-all'); const show = all.hidden; all.hidden = !show;
      const b = $('#card-expand'); b.textContent = show ? '카드 접기' : '전체 카드 펼쳐 보기'; b.setAttribute('aria-expanded', String(show));
    });
    update();
    const keyHandler = (e) => {
      if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
      if (e.key === 'ArrowLeft') prev.click(); if (e.key === 'ArrowRight') next.click();
    };
    document.addEventListener('keydown', keyHandler);
    onCleanup(() => document.removeEventListener('keydown', keyHandler));
  }

  /* ───────────────────────── 활동 디스패치 ───────────────────────── */
  function mountActivity(root, L, finish) {
    const act = L.activity;
    const map = { plan: mountPlan, balance: mountBalance, sort: mountSort, scenario: mountScenario, match: mountMatch, breath: mountBreath, quiz: mountQuizLesson, myth: mountMythLesson, order: mountOrder, firstaid: mountFirstAid, cpr: mountCpr, bingo: mountBingo };
    const fn = map[act.type];
    if (!fn) { root.innerHTML = '<div class="fb warn">준비 중인 활동이에요.</div>'; return; }
    fn(root, L, act, finish);
  }
  function mountExtras(L) {
    const root = $('#extras-root'); if (!root) return;
    const extras = L.extras || [];
    if (!extras.length) return;
    root.innerHTML = extras.map((ex, i) => `<section class="lesson-section extra-act" id="extra-${i}" data-extra="${esc(ex.type)}" aria-label="${esc(ex.title)}">
      <h2 class="section-title">${ex.type === 'spectrum' ? '🎚️ 실시간 생각 스펙트럼' : ex.type === 'puzzle' ? '🧩 4인 협동 단서 퍼즐' : '🔗 도움 요청 기관 매칭'} <span class="count">${esc(ex.title)}</span></h2>
      <div id="extra-${i}-root"></div>
    </section>`).join('');
    extras.forEach((ex, i) => {
      const c = $('#extra-' + i + '-root');
      if (ex.type === 'spectrum') mountSpectrum(c, L, ex);
      else if (ex.type === 'puzzle') mountPuzzle(c, L, ex);
      else if (ex.type === 'match') mountExtraMatch(c, L, ex);
    });
  }

  /* ───────────────────────── 1차시: 건강관리 설계 보드 ───────────────────────── */
  function mountPlan(root, L, act, finish) {
    const st = act.steps;
    const state = { problemOpt: '', problemCustom: '', factor: new Set(), solution: new Set(), solutionCustom: '', support: new Set(), plan: '' };
    root.innerHTML = `<div class="act act-plan" data-act="plan">
      <h3>🗺️ ${esc(act.title)}</h3>
      <p class="act-intro">${esc(act.intro)}</p>
      <div class="plan-step"><h4>${esc(st.problemLabel)}</h4>
        <div class="opt-grid" data-group="problem">${st.problemOptions.map((o, i) => `<button type="button" class="opt-btn" data-choice="${i}">${esc(o)}</button>`).join('')}</div>
        <input class="plan-inline-input" id="plan-problem-custom" placeholder="${esc(st.problemCustom)} (직접 입력)" maxlength="40" aria-label="건강 고민 직접 입력">
      </div>
      <div class="plan-step"><h4>${esc(st.factorLabel)}</h4>
        <div class="chips" data-group="factor">${st.factorOptions.map((o, i) => `<button type="button" class="chip-btn" data-choice="${i}">${esc(o)}</button>`).join('')}</div>
      </div>
      <div class="plan-step"><h4>${esc(st.solutionLabel)}</h4>
        <div class="chips" data-group="solution">${st.solutionOptions.map((o, i) => `<button type="button" class="chip-btn" data-choice="${i}">${esc(o)}</button>`).join('')}</div>
        <input class="plan-inline-input" id="plan-solution-custom" placeholder="${esc(st.solutionCustom)} (직접 입력)" maxlength="50" aria-label="해결 방법 직접 입력">
      </div>
      <div class="plan-step"><h4>${esc(st.planLabel)}</h4>
        <p class="small muted" style="margin:0 0 6px">${esc(st.planHint)}</p>
        <input class="plan-inline-input" id="plan-plan" style="margin-top:0" placeholder="${esc(st.planPlaceholder)}" maxlength="120" aria-label="나의 학습 계획">
      </div>
      <div class="plan-step"><h4>${esc(st.supportLabel)}</h4>
        <div class="chips" data-group="support">${st.supportOptions.map((o, i) => `<button type="button" class="chip-btn" data-choice="${i}">${esc(o)}</button>`).join('')}</div>
      </div>
      <div class="plan-summary" id="plan-summary" hidden></div>
      <div class="fb warn" id="plan-hint" style="display:none"></div>
      <div style="display:flex;justify-content:center;margin-top:12px"><button type="button" class="btn primary" id="plan-done">✅ 나의 계획 완성!</button></div>
    </div>`;

    $$('[data-group="problem"] .opt-btn', root).forEach((b) => b.addEventListener('click', () => {
      $$('[data-group="problem"] .opt-btn', root).forEach((x) => x.classList.toggle('is-picked', x === b));
      state.problemOpt = st.problemOptions[+b.dataset.choice];
      const ci = $('#plan-problem-custom', root); if (ci.value.trim()) { ci.value = ''; state.problemCustom = ''; }
    }));
    $('#plan-problem-custom', root).addEventListener('input', (e) => {
      state.problemCustom = e.target.value;
      if (e.target.value.trim()) { $$('[data-group="problem"] .opt-btn', root).forEach((x) => x.classList.remove('is-picked')); state.problemOpt = ''; }
    });
    [['factor', state.factor], ['solution', state.solution], ['support', state.support]].forEach(([g, set]) => {
      $$('[data-group="' + g + '"] .chip-btn', root).forEach((b) => b.addEventListener('click', () => {
        const v = st[g + 'Options'][+b.dataset.choice];
        if (set.has(v)) { set.delete(v); b.classList.remove('is-picked'); } else { set.add(v); b.classList.add('is-picked'); }
      }));
    });
    $('#plan-solution-custom', root).addEventListener('input', (e) => { state.solutionCustom = e.target.value; });
    $('#plan-plan', root).addEventListener('input', (e) => { state.plan = e.target.value; });

    $('#plan-done', root).addEventListener('click', () => {
      const problem = state.problemCustom.trim() || state.problemOpt;
      const solutions = Array.from(state.solution); const solCustom = state.solutionCustom.trim();
      const missing = [];
      if (problem.length < 1) missing.push('① 건강 고민을 고르거나 직접 써요');
      if (state.factor.size < 2) missing.push('② 영향 요인을 2개 이상 골라요');
      if (solutions.length < 1 && solCustom.length < 1) missing.push('③ 해결 방법을 1개 이상 골라요');
      if (state.plan.trim().length < 5) missing.push('④ 학습 계획을 5자 이상 적어요');
      if (state.support.size < 1) missing.push('🤝 사회적 지지를 1개 이상 골라요');
      const hint = $('#plan-hint', root);
      if (missing.length) { hint.style.display = 'block'; hint.innerHTML = '아직 비어 있어요:<br>· ' + missing.map(esc).join('<br>· '); return; }
      hint.style.display = 'none';
      const sum = $('#plan-summary', root); sum.hidden = false;
      sum.innerHTML = `<b>🌱 나의 건강관리 프로젝트 (요약)</b><dl>
        <dt>① 문제</dt><dd>${esc(problem)}</dd>
        <dt>② 영향 요인</dt><dd>${esc(Array.from(state.factor).join(', '))}</dd>
        <dt>③ 해결 방법</dt><dd>${esc(solutions.concat(solCustom ? [solCustom] : []).join(', '))}</dd>
        <dt>④ 학습 계획</dt><dd>${esc(state.plan.trim())}</dd>
        <dt>🤝 사회적 지지</dt><dd>${esc(Array.from(state.support).join(', '))}</dd>
      </dl>`;
      finish({ perfect: true, score: 4, total: 4, summary: '건강관리 4단계 + 사회적 지지 완성!' });
      toast('나의 건강관리 프로젝트 완성! 🎉');
    });
  }

  /* ───────────────────────── 2차시: 자가 진단 + 하루 균형 ───────────────────────── */
  function mountBalance(root, L, act, finish) {
    const vals = {}; act.sliders.forEach((s) => { vals[s.id] = s.value; });
    const signals = act.signals.map(() => null);
    root.innerHTML = `<div class="act act-balance" data-act="balance">
      <h3>📊 ${esc(act.title)}</h3><p class="act-intro">${esc(act.intro)}</p>
      <h4>① 몸·마음·기관별 신호 체크</h4>
      <div class="signal-grid">${act.signals.map((t, i) => `<div class="signal-item" data-sig="${i}"><span>${esc(t)}</span><div class="signal-btns"><button type="button" class="sig-btn" data-v="yes">있어요</button><button type="button" class="sig-btn" data-v="no">없어요</button></div></div>`).join('')}</div>
      <h4 style="margin-top:16px">② 하루 습관 슬라이더</h4>
      <div class="daybar" aria-hidden="true"><span class="s-sleep" id="bar-sleep"></span><span class="s-screen" id="bar-screen"></span><span class="s-other" id="bar-other"></span></div>
      <div class="day-legend"><span><i style="background:#8EBDF7"></i>수면</span><span><i style="background:#FFB7A1"></i>화면</span><span><i style="background:#E8F1EE"></i>그 밖의 시간(24시간)</span></div>
      ${act.sliders.map((s) => `<div class="slider-row"><label for="bal-${s.id}">${esc(s.label)} <span class="ideal">(권장 ${esc(s.ideal)})</span></label><span class="range-val" id="bal-val-${s.id}">${s.value}${esc(s.unit)}</span><input type="range" id="bal-${s.id}" data-sid="${s.id}" min="${s.min}" max="${s.max}" step="${s.step}" value="${s.value}" aria-label="${esc(s.label)}"></div>`).join('')}
      <div id="bal-result" style="margin-top:12px"></div>
      <div style="display:flex;justify-content:center;margin-top:12px"><button type="button" class="btn primary" id="bal-go" disabled>🔎 내 건강 상태 확인</button></div>
    </div>`;

    const updateBars = () => {
      const sleepPct = Math.min(100, (vals.sleep / 24) * 100);
      const screenPct = Math.min(100 - sleepPct, (vals.screen / 24) * 100);
      $('#bar-sleep', root).style.width = sleepPct + '%';
      $('#bar-screen', root).style.width = screenPct + '%';
      $('#bar-other', root).style.width = Math.max(0, 100 - sleepPct - screenPct) + '%';
    };
    $$('.sig-btn', root).forEach((b) => b.addEventListener('click', () => {
      const item = b.closest('.signal-item'); const i = +item.dataset.sig; const v = b.dataset.v === 'yes';
      signals[i] = v;
      $$('.sig-btn', item).forEach((x) => { x.classList.toggle('is-yes', x === b && v); x.classList.toggle('is-no', x === b && !v); });
      $('#bal-go', root).disabled = signals.some((x) => x === null);
    }));
    act.sliders.forEach((s) => {
      const inp = $('#bal-' + s.id, root);
      inp.addEventListener('input', () => { vals[s.id] = +inp.value; $('#bal-val-' + s.id, root).textContent = (+inp.value) + s.unit; updateBars(); });
    });
    updateBars();

    $('#bal-go', root).addEventListener('click', () => {
      const yesCount = signals.filter((x) => x === true).length;
      let habit = 0;
      habit += (vals.sleep >= 8 && vals.sleep <= 10) ? 2 : (vals.sleep >= 7 ? 1 : 0);
      habit += (vals.screen <= 2) ? 2 : (vals.screen <= 4 ? 1 : 0);
      habit += (vals.tooth >= 3) ? 2 : (vals.tooth === 2 ? 1 : 0);
      habit += (vals.wash === 1 || vals.wash === 2) ? 2 : (vals.wash === 3 ? 1 : 0);
      let band, emoji;
      if (yesCount >= 4 || habit <= 3) { band = '몸과 마음이 쉬고 싶어 해요. 아래 작은 실천부터 시작해요!'; emoji = '🫶'; }
      else if (yesCount <= 1 && habit >= 7) { band = '아주 좋아요! 지금 습관을 그대로 지켜요.'; emoji = '🌟'; }
      else { band = '조금만 바꾸면 훨씬 좋아져요!'; emoji = '🙂'; }
      const tips = [];
      if (vals.sleep < 8) tips.push('잠들기 1시간 전 화면을 끄고 8~10시간 자기');
      if (vals.screen > 2) tips.push('화면 20분마다 20초 동안 6m 먼 곳 보기 (20-20-20)');
      if (vals.tooth < 3) tips.push('식후 하루 3번, 2분 이상 양치하기');
      if (vals.wash < 1 || vals.wash > 2) tips.push('미지근한 물과 순한 세안제로 하루 1~2회 세안·샤워');
      if (yesCount >= 1) tips.push('신호가 3일 이상 계속되면 보건실·의료진과 상담하기');
      if (!tips.length) tips.push('지금 습관을 유지하고, 주말에도 비슷한 시간에 자고 일어나요');
      const res = $('#bal-result', root);
      res.innerHTML = `<div class="fb ${yesCount >= 4 || habit <= 3 ? 'err' : (yesCount <= 1 && habit >= 7 ? 'ok' : 'warn')}">
        <b>${emoji} ${esc(band)}</b><br>체크한 신호 ${yesCount}개 · 습관 점수 ${habit}/8<br>
        <span class="small">맞춤 실천 팁</span><ul style="margin:4px 0 0;padding-left:18px">${tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`;
      finish({ perfect: true, score: 4, total: 4, summary: `신호 ${yesCount}개 · 하루 습관 점수 ${habit}/8` });
      toast('진단 결과를 확인했어요!');
      res.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  /* ───────────────────────── 4차시: 카드 분류 ───────────────────────── */
  function mountSort(root, L, act, finish) {
    const cards = shuffle(act.cards.map((c, i) => Object.assign({ idx: i }, c)));
    let idx = 0, firstTry = 0, wrongThis = false, locked = false, completed = false;
    root.innerHTML = `<div class="act act-sort" data-act="sort">
      <h3>🃏 ${esc(act.title)}</h3><p class="act-intro">${esc(act.intro)}</p>
      <div class="sort-progress" id="sort-progress"></div>
      <div class="sort-card" id="sort-card"></div>
      <div class="sort-bins">${act.bins.map((b, i) => `<button type="button" class="sort-bin b${i}" data-bin="${i}">${esc(b.label)}</button>`).join('')}</div>
      <div id="sort-fb"></div>
      <div id="sort-result"></div>
    </div>`;
    const cardEl = $('#sort-card', root), fbEl = $('#sort-fb', root), resEl = $('#sort-result', root), progEl = $('#sort-progress', root);
    function renderCard() {
      if (idx >= cards.length) return;
      const c = cards[idx];
      progEl.textContent = idx + ' / ' + cards.length + ' 완료';
      cardEl.textContent = c.text; cardEl.dataset.answer = String(c.bin); cardEl.dataset.idx = String(idx);
      locked = false; wrongThis = false;
    }
    function complete() {
      if (completed) return; completed = true;
      resEl.innerHTML = `<div class="fb ok">🎉 ${cards.length}장을 모두 분류했어요! 첫 시도에 ${firstTry}장을 맞혔어요.</div><div style="text-align:center;margin-top:10px"><button type="button" class="btn ghost small" id="sort-retry">🔄 다시 분류하기</button></div>`;
      $('#sort-retry', root).addEventListener('click', () => mountSort(root, L, act, finish));
      finish({ perfect: firstTry >= cards.length - 1, score: firstTry, total: cards.length, summary: `${cards.length}장 중 첫 시도 정답 ${firstTry}장` });
      toast('카드 분류 완료!');
    }
    $$('.sort-bin', root).forEach((btn) => btn.addEventListener('click', () => {
      if (completed || locked) return;
      const c = cards[idx]; const bin = +btn.dataset.bin;
      if (bin === c.bin) {
        if (!wrongThis) firstTry++;
        locked = true;
        fbEl.innerHTML = `<div class="fb ok">✓ 맞아요! ${esc(c.why)}</div><div class="scene-nav"><button type="button" class="btn primary small" id="sort-next">${idx === cards.length - 1 ? '결과 보기 →' : '다음 카드 →'}</button></div>`;
        $('#sort-next', fbEl).addEventListener('click', () => {
          idx++; fbEl.innerHTML = '';
          if (idx >= cards.length) { progEl.textContent = cards.length + ' / ' + cards.length + ' 완료'; cardEl.textContent = '모두 완료! 🎉'; complete(); }
          else renderCard();
        });
      } else {
        wrongThis = true;
        fbEl.innerHTML = '<div class="fb warn">아직이에요! 다시 생각해 보고 골라 보세요.</div>';
        cardEl.classList.remove('shake'); void cardEl.offsetWidth; cardEl.classList.add('shake');
      }
    }));
    renderCard();
  }

  /* ───────────────────────── 5·6·12·13차시: 시나리오 + 카톡방 ───────────────────────── */
  function themBubble(chat, text) {
    const row = document.createElement('div'); row.className = 'bubble-row them';
    const av = document.createElement('div'); av.className = 'avatar'; av.textContent = chat.avatar || '💬'; av.setAttribute('aria-hidden', 'true');
    const col = document.createElement('div'); col.className = 'bubble-col';
    const nm = document.createElement('span'); nm.className = 'bubble-name'; nm.textContent = chat.name;
    const b = document.createElement('div'); b.className = 'bubble them'; b.textContent = text;
    col.append(nm, b); row.append(av, col);
    return row;
  }
  function meBubble(m) {
    const row = document.createElement('div'); row.className = 'bubble-row me';
    const col = document.createElement('div'); col.className = 'bubble-col';
    const nm = document.createElement('span'); nm.className = 'bubble-name'; nm.style.textAlign = 'right'; nm.textContent = m.nickname + ' (나)';
    const b = document.createElement('div'); b.className = 'bubble me'; b.textContent = m.text; b.setAttribute('data-testid', 'my-bubble');
    const meta = document.createElement('span'); meta.className = 'bubble-meta';
    meta.textContent = fmtClock(m.ts) + ' · ' + (m.status === 'approved' ? '승인됨 (전자칠판)' : '승인 대기 중');
    col.append(nm, b, meta); row.append(col);
    return row;
  }

  function mountScenario(root, L, act, finish) {
    const scenes = act.scenes;
    let idx = 0;
    const picks = {}; const sent = {};
    let helpDone = false, helpMounted = false, completed = false;

    root.innerHTML = `<div class="act act-scenario" data-act="scenario">
      <h3>🎭 ${esc(act.title)}</h3><p class="act-intro">${esc(act.intro)}</p>
      <div class="scene-tabs" role="tablist" id="scene-tabs">${scenes.map((s, i) => `<button type="button" class="scene-tab" role="tab" data-scene="${i}">${esc(s.tab)}</button>`).join('')}</div>
      <div id="scene-panel"></div>
      <div class="kakao" id="kakao">
        <div class="kakao-head"><span class="k-back" aria-hidden="true">‹</span><div><span class="k-title" id="kakao-title"></span><span class="k-sub" id="kakao-sub"></span></div><span class="k-right" id="kakao-room"></span></div>
        <div class="kakao-body" id="kakao-body" aria-live="polite"></div>
        <div class="kakao-form">
          <input id="kakao-nick" placeholder="닉네임 (예: 3조-토끼 / 10312)" maxlength="20" aria-label="닉네임">
          <input id="kakao-input" placeholder="내 카톡 답장을 입력하세요" maxlength="200" aria-label="내 카톡 답장">
          <button type="button" class="kakao-send" id="kakao-send">전송</button>
        </div>
        <div class="kakao-status" id="kakao-status"></div>
      </div>
      <div id="scenario-after"></div>
    </div>`;

    const tabs = $$('#scene-tabs .scene-tab', root);
    const panel = $('#scene-panel', root);
    function renderTabs() {
      tabs.forEach((t, i) => {
        t.classList.toggle('is-active', i === idx);
        t.classList.toggle('is-done', !!(picks[scenes[i].id] && picks[scenes[i].id].done));
        t.setAttribute('aria-selected', String(i === idx));
      });
    }
    function renderScene() {
      const sc = scenes[idx];
      panel.innerHTML = `<div class="scene-situation"><b>${esc(sc.tab)}</b> — ${esc(sc.situation)}</div>
        <div class="scene-options">${sc.options.map((o, i) => `<button type="button" class="opt-btn" data-opt="${i}">${esc(o.text)}</button>`).join('')}</div>
        <div id="scene-fb"></div>
        <div class="scene-nav" id="scene-nav"></div>`;
      const p = picks[sc.id];
      if (p && p.done) restoreAnswered(sc, p);
      renderTabs(); renderKakao(sc);
    }
    function restoreAnswered(sc, p) {
      $$('.opt-btn', panel).forEach((b) => {
        const i = +b.dataset.opt; b.disabled = true;
        if (sc.options[i].best) b.classList.add('is-correct'); else if (i === p.chosen) b.classList.add('is-wrong');
      });
      $('#scene-fb', panel).innerHTML = `<div class="fb ok"><b>✓ 최고의 선택!</b> ${esc(sc.options[p.chosen].feedback)}</div>`;
      renderNav(sc);
    }
    function renderNav(sc) {
      const nav = $('#scene-nav', panel); nav.innerHTML = '';
      if (idx < scenes.length - 1) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn primary small'; b.id = 'scene-next'; b.textContent = '다음 상황 →';
        b.addEventListener('click', () => { idx++; renderScene(); panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
        nav.appendChild(b);
      } else {
        const hint = document.createElement('span'); hint.className = 'small muted'; hint.textContent = '모든 상황을 마쳤어요! 카톡 답장도 보내 보세요 💬';
        nav.appendChild(hint);
      }
    }
    panel.addEventListener('click', (e) => {
      const btn = e.target.closest('.opt-btn'); if (!btn || btn.disabled) return;
      const sc = scenes[idx]; const i = +btn.dataset.opt; const o = sc.options[i];
      const p = picks[sc.id] || (picks[sc.id] = { done: false, firstTry: true, chosen: null });
      if (p.done) return;
      if (o.best) {
        p.done = true; p.chosen = i;
        $$('.opt-btn', panel).forEach((b) => { b.disabled = true; const k = +b.dataset.opt; if (sc.options[k].best) b.classList.add('is-correct'); else if (k === i) b.classList.add('is-wrong'); });
        $('#scene-fb', panel).innerHTML = `<div class="fb ok"><b>✓ 최고의 선택!</b> ${esc(o.feedback)}</div>`;
        renderNav(sc); renderTabs();
        toast('상황 해결! 아래 카톡방에서 답장을 보내 보세요 💬');
        maybeComplete();
      } else {
        p.firstTry = false;
        btn.classList.add('is-wrong'); btn.disabled = true;
        $('#scene-fb', panel).innerHTML = `<div class="fb warn"><b>다시 생각해 볼까요?</b> ${esc(o.feedback)}</div>`;
      }
    });
    tabs.forEach((t) => t.addEventListener('click', () => { idx = +t.dataset.scene; renderScene(); }));

    function renderKakao(sc) {
      const cfg = rtCfg();
      $('#kakao-title', root).textContent = sc.chat.name;
      $('#kakao-sub', root).textContent = sc.chat.sub || '';
      $('#kakao-room', root).textContent = '방 ' + cfg.room;
      const body = $('#kakao-body', root); body.innerHTML = '';
      (sc.chat.messages || []).forEach((t) => body.appendChild(themBubble(sc.chat, t)));
      (sent[sc.id] || []).forEach((m) => body.appendChild(meBubble(m)));
      const nick = $('#kakao-nick', root); if (!nick.value) nick.value = cfg.nickname || '';
      const st = $('#kakao-status', root);
      if (cfg.url) { st.className = 'kakao-status is-live'; st.textContent = '🟢 실시간 서버 연결됨 — 선생님이 승인하면 전자칠판에 떠요.'; }
      else { st.className = 'kakao-status'; st.textContent = '🧪 데모 모드 — 이 브라우저에만 저장돼요. 배포된 앱에서는 선생님 화면으로 전송돼요.'; }
      body.scrollTop = body.scrollHeight;
    }
    let sending = false;
    async function sendKakao() {
      if (sending) return;
      const sc = scenes[idx];
      const nickEl = $('#kakao-nick', root), msgEl = $('#kakao-input', root), btn = $('#kakao-send', root), st = $('#kakao-status', root);
      const nickname = nickEl.value.trim(); const message = msgEl.value.trim();
      if (nickname.length < 1) { toast('닉네임을 먼저 적어 주세요 (예: 3조-토끼)'); nickEl.focus(); return; }
      if (message.length < 1) { toast('답장 내용을 입력해 주세요'); msgEl.focus(); return; }
      sending = true; btn.disabled = true;
      try {
        const res = await rtSubmit({ lesson: L.no, nickname: nickname, message: message, kind: 'kakao' });
        rtSaveCfg({ nickname: nickname });
        (sent[sc.id] = sent[sc.id] || []).push({ text: message, nickname: nickname, status: res.status, ts: new Date().toISOString() });
        msgEl.value = '';
        renderKakao(sc);
        if (res.flagged) toast('⚠️ 주의가 필요한 표현이 감지됐어요. 선생님이 확인 후 승인해요.');
        else toast(res.status === 'approved' ? '전송 완료! 전자칠판에 떠요' : '전송 완료! 선생님 승인을 기다려요');
      } catch (e) {
        st.className = 'kakao-status is-err';
        st.textContent = '⚠️ 전송에 실패했어요. 잠시 후 다시 시도해 주세요. (' + (e.message || 'error') + ')';
        toast('전송 실패 — 다시 시도해 주세요');
      } finally { sending = false; btn.disabled = false; }
    }
    $('#kakao-send', root).addEventListener('click', sendKakao);
    $('#kakao-input', root).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); sendKakao(); } });

    function maybeComplete() {
      if (completed) return;
      if (!scenes.every((s) => picks[s.id] && picks[s.id].done)) return;
      if (act.helpMatch && !helpDone) {
        if (!helpMounted) {
          helpMounted = true;
          const after = $('#scenario-after', root);
          after.innerHTML = `<div class="fb warn"><b>🆘 마지막 도전!</b> ${esc(act.helpMatch.title)} — ${esc(act.helpMatch.intro)}</div><div id="help-root" style="margin-top:8px"></div>`;
          mountMatchInto($('#help-root', after), act.helpMatch, () => { helpDone = true; maybeComplete(); });
          after.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        return;
      }
      completed = true;
      const firstTryCount = scenes.filter((s) => picks[s.id].firstTry).length;
      finish({ perfect: firstTryCount === scenes.length, score: firstTryCount, total: scenes.length, summary: `상황 ${scenes.length}개 중 첫 시도 최선의 선택 ${firstTryCount}개` });
      toast('시나리오 활동 완료! 🎉');
    }
    renderScene();
  }

  /* ───────────────────────── 매칭 게임(공용) ───────────────────────── */
  function mountMatchInto(container, spec, onDone) {
    const lefts = shuffle(spec.pairs.map((p, i) => ({ i: i, text: p.left })));
    const rights = shuffle(spec.pairs.map((p, i) => ({ i: i, text: p.right })));
    let pickedL = null, pickedR = null, errors = 0, solved = false;
    const matched = new Set();
    container.innerHTML = `<div class="match" data-act="match">
      <div class="match-board">
        <div class="match-col"><h4>${esc(spec.leftTitle || '왼쪽')}</h4><div data-col="L">${lefts.map((o) => `<button type="button" class="match-card" data-side="L" data-i="${o.i}">${esc(o.text)}</button>`).join('')}</div></div>
        <div class="match-col"><h4>${esc(spec.rightTitle || '오른쪽')}</h4><div data-col="R">${rights.map((o) => `<button type="button" class="match-card ${spec.kind === 'help' ? 'kind-help' : ''}" data-side="R" data-i="${o.i}">${esc(o.text)}</button>`).join('')}</div></div>
      </div>
      <div class="match-fb" id="match-fb"></div>
      ${spec.note ? `<p class="match-note">${esc(spec.note)}</p>` : ''}
    </div>`;
    const fb = $('#match-fb', container); const total = spec.pairs.length;
    function attempt() {
      const l = pickedL, r = pickedR; pickedL = null; pickedR = null;
      l.classList.remove('is-picked'); r.classList.remove('is-picked');
      if (l.dataset.i === r.dataset.i) {
        l.classList.add('is-matched'); r.classList.add('is-matched'); l.disabled = true; r.disabled = true;
        matched.add(l.dataset.i);
        fb.innerHTML = `<div class="fb ok">짝! 맞아요 (${matched.size} / ${total})</div>`;
        if (matched.size === total && !solved) {
          solved = true;
          fb.innerHTML = `<div class="fb ok">🎉 모두 연결했어요!${errors ? ' (다시 시도 ' + errors + '번)' : ' 한 번에 모두 맞혔어요!'}</div>`;
          onDone({ perfect: errors <= 1, errors: errors, score: total, total: total });
        }
      } else {
        errors++;
        [l, r].forEach((b) => { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); });
        fb.innerHTML = '<div class="fb warn">짝이 아니에요. 다시 생각해 보고 골라 보세요.</div>';
      }
    }
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('.match-card'); if (!btn || btn.disabled || solved) return;
      const side = btn.dataset.side;
      if (side === 'L') { if (pickedL && pickedL !== btn) pickedL.classList.remove('is-picked'); pickedL = (pickedL === btn) ? null : btn; if (pickedL) pickedL.classList.add('is-picked'); }
      else { if (pickedR && pickedR !== btn) pickedR.classList.remove('is-picked'); pickedR = (pickedR === btn) ? null : btn; if (pickedR) pickedR.classList.add('is-picked'); }
      if (pickedL && pickedR) attempt();
    });
  }
  function mountMatch(root, L, act, finish) {
    root.innerHTML = `<div class="act act-match" data-act="match">
      <h3>🔗 ${esc(act.title)}</h3><p class="act-intro">${esc(act.intro)}</p>
      <div id="match-root"></div>
      ${act.info ? `<p class="match-note">💡 ${esc(act.info)}</p>` : ''}
    </div>`;
    mountMatchInto($('#match-root', root), act, (res) => {
      finish({ perfect: res.perfect, score: res.total, total: res.total, summary: `${res.total}쌍 매칭 완료 (오답 시도 ${res.errors}번)` });
      toast('매칭 완료! 🎉');
    });
  }
  function mountExtraMatch(root, L, act) {
    root.innerHTML = `<div class="act" data-act="match-extra"><p class="act-intro">${esc(act.intro || '')}</p><div id="match-root"></div></div>`;
    mountMatchInto($('#match-root', root), act, () => toast('도움 요청 기관을 모두 연결했어요! 🎉'));
  }

  /* ───────────────────────── 9차시: 스트레스 온도계 + 4-7-8 호흡 ───────────────────────── */
  function mountBreath(root, L, act, finish) {
    const vals = {}; act.sliders.forEach((s) => { vals[s.id] = s.value; });
    let running = false, done = false;
    root.innerHTML = `<div class="act act-breath" data-act="breath">
      <h3>🫁 ${esc(act.title)}</h3><p class="act-intro">${esc(act.intro)}</p>
      <div id="breath-s1">
        <h4>🌡️ 1단계 · 스트레스 온도계</h4>
        ${act.sliders.map((s) => `<div class="slider-row"><label for="br-${s.id}">${esc(s.label)}</label><span class="range-val" id="br-val-${s.id}">${s.value}</span><input type="range" id="br-${s.id}" data-sid="${s.id}" min="${s.min}" max="${s.max}" step="1" value="${s.value}" aria-label="${esc(s.label)}"></div>`).join('')}
        <div class="thermo" aria-hidden="true"><span class="marker" id="br-marker" style="left:50%"></span></div>
        <div class="fb ok" id="br-band"></div>
        <div style="text-align:center;margin-top:10px"><button type="button" class="btn primary" id="br-next">다음: 4-7-8 호흡 따라 하기 →</button></div>
      </div>
      <div id="breath-s2" hidden>
        <h4>🫁 2단계 · 4-7-8 호흡 3회</h4>
        <p class="small muted">코로 4초 들이마시고 → 7초 멈추고 → 입으로 8초 천천히 내쉬어요. 총 3회!</p>
        <div class="breath-box">
          <div class="breath-circle" id="br-circle"><div><div id="br-phase">준비됐나요?</div><div class="breath-count" id="br-count"></div></div></div>
          <div class="small muted" id="br-cycle">0 / ${act.breath.cycles}회</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
            <button type="button" class="btn primary" id="br-start">▶ 호흡 시작</button>
            <button type="button" class="btn ghost small" id="br-skip">호흡 건너뛰고 활동 완료</button>
          </div>
        </div>
      </div>
    </div>`;
    const total = () => act.sliders.reduce((a, s) => a + vals[s.id], 0);
    function updateThermo() {
      const t = total(); const pct = Math.round((t / (act.sliders.length * 10)) * 100);
      $('#br-marker', root).style.left = pct + '%';
      const band = $('#br-band', root);
      if (t <= 8) { band.className = 'fb ok'; band.textContent = '🌤️ 스트레스 온도 낮음 — 지금 페이스를 지켜요.'; }
      else if (t <= 17) { band.className = 'fb warn'; band.textContent = '⛅ 스트레스 온도 보통 — 나만의 소화제를 챙겨요.'; }
      else { band.className = 'fb err'; band.textContent = '🌡️ 스트레스 온도 높음 — 오늘은 쉬고, 믿는 사람과 이야기해요.'; }
    }
    act.sliders.forEach((s) => {
      const inp = $('#br-' + s.id, root);
      inp.addEventListener('input', () => { vals[s.id] = +inp.value; $('#br-val-' + s.id, root).textContent = inp.value; updateThermo(); });
    });
    updateThermo();
    $('#br-next', root).addEventListener('click', () => { $('#breath-s1', root).hidden = true; $('#breath-s2', root).hidden = false; $('#breath-s2', root).scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
    function finishBreath(perfect) {
      if (done) return; done = true;
      const t = total();
      finish({ perfect: perfect, stars: perfect ? 3 : 2, score: perfect ? 3 : 1, total: 3, summary: `스트레스 온도 ${t}/30 · ${perfect ? '4-7-8 호흡 3회 완료' : '호흡은 다음에'}` });
      toast('스트레스 관리 활동 완료!');
    }
    $('#br-start', root).addEventListener('click', () => {
      if (running || done) return;
      running = true;
      const b = act.breath;
      const phases = [['inhale', b.inhale, '코로 들이마셔요'], ['hold', b.hold, b.hold + '초 멈춰요'], ['exhale', b.exhale, '입으로 천천히 내쉬어요']];
      let cycle = 1, pi = 0, remain = phases[0][1] * 1000, last = Date.now();
      const circle = $('#br-circle', root), phaseEl = $('#br-phase', root), countEl = $('#br-count', root);
      $('#br-start', root).disabled = true;
      circle.className = 'breath-circle inhale'; phaseEl.textContent = phases[0][2]; countEl.textContent = Math.ceil(remain / 1000);
      $('#br-cycle', root).textContent = cycle + ' / ' + b.cycles + '회';
      const tid = makeInterval(() => {
        const now = Date.now(); remain -= (now - last); last = now;
        if (remain <= 0) {
          pi++;
          if (pi >= phases.length) { pi = 0; cycle++; }
          if (cycle > b.cycles) {
            clearInterval(tid);
            $('#br-cycle', root).textContent = b.cycles + ' / ' + b.cycles + '회';
            phaseEl.textContent = '🫧 잘했어요!'; countEl.textContent = '';
            circle.className = 'breath-circle';
            $('#breath-s2', root).insertAdjacentHTML('beforeend', '<div class="fb ok" id="breath-done">🫧 3회 호흡을 마쳤어요! 마음이 한결 가벼워졌나요?</div>');
            running = false; finishBreath(true);
            return;
          }
          remain = phases[pi][1] * 1000;
          circle.className = 'breath-circle ' + phases[pi][0];
          phaseEl.textContent = phases[pi][2];
          $('#br-cycle', root).textContent = cycle + ' / ' + b.cycles + '회';
        }
        countEl.textContent = Math.max(1, Math.ceil(remain / 1000));
      }, 100);
    });
    $('#br-skip', root).addEventListener('click', () => {
      if (done) return;
      $('#breath-s2', root).insertAdjacentHTML('beforeend', '<div class="fb warn" id="breath-done">호흡은 다음에 해 보아요. 활동을 완료로 표시했어요.</div>');
      running = false; finishBreath(false);
    });
  }

  /* ───────────────────────── 퀴즈 엔진 (공용) ───────────────────────── */
  function mountQuiz(container, questions, opts, onFinish) {
    opts = opts || {};
    let i = 0, correct = 0, answered = false, log = [], finished = false;
    function start() { i = 0; correct = 0; log = []; finished = false; renderQ(); }
    function renderQ() {
      const q = questions[i];
      container.innerHTML = `<div class="quiz" data-quiz>
        <div class="quiz-head"><span class="quiz-progress">문제 ${i + 1} / ${questions.length}</span><span class="quiz-dots">${questions.map((_, k) => `<span class="qdot ${k < i ? (log[k] ? 'is-done' : 'is-wrong') : ''}"></span>`).join('')}</span></div>
        <div class="quiz-q"><span class="badge">${esc(q.badge || (q.type === 'ox' ? 'O / X 퀴즈' : '4지선다'))}</span><p class="quiz-q-text">${esc(q.q)}</p></div>
        <div class="quiz-opts" role="group" aria-label="선택지">
          ${q.options.map((o, k) => {
            let label;
            if (q.type === 'ox' && q.options[0] === 'O') label = (k === 0 ? '⭕ O (맞아요)' : '❌ X (아니에요)');
            else if (q.type === 'ox') label = o;
            else label = (k + 1) + '. ' + o;
            return `<button type="button" class="opt-btn" data-k="${k}">${esc(label)}</button>`;
          }).join('')}
        </div>
        <div id="quiz-after"></div>
      </div>`;
      answered = false;
      $$('.quiz-opts .opt-btn', container).forEach((btn) => btn.addEventListener('click', () => choose(+btn.dataset.k)));
    }
    function choose(k) {
      if (answered) return; answered = true;
      const q = questions[i]; const ok = k === q.answer;
      if (ok) correct++; log[i] = ok;
      $$('.quiz-opts .opt-btn', container).forEach((b, idx2) => {
        b.disabled = true;
        if (idx2 === q.answer) b.classList.add('is-correct');
        if (idx2 === k && !ok) b.classList.add('is-wrong');
      });
      const after = $('#quiz-after', container);
      after.innerHTML = `<div class="quiz-explain ${ok ? 'is-ok' : 'is-no'}" data-testid="explain"><b>${ok ? '✅ 정답이에요!' : '❌ 아쉬워요!'}</b>💡 ${esc(q.explain)}</div>
        <div class="quiz-next-row"><button type="button" class="btn primary" id="quiz-next">${i === questions.length - 1 ? '결과 보기 →' : '다음 문제 →'}</button></div>`;
      $('#quiz-next', after).addEventListener('click', () => { if (i < questions.length - 1) { i++; renderQ(); } else showResult(); });
    }
    function showResult() {
      const total = questions.length; const ratio = total ? correct / total : 0;
      const msg = ratio === 1 ? '🏆 만점! 완벽해요!' : ratio >= 0.75 ? '🌟 아주 잘했어요!' : ratio >= 0.5 ? '👍 절반 이상 맞혔어요!' : '💪 해설을 다시 읽고 도전해요!';
      container.innerHTML = `<div class="quiz-result" data-testid="quiz-result">
        <div class="qr-emoji">${ratio === 1 ? '🎉' : ratio >= 0.75 ? '🌟' : '📘'}</div>
        <div class="quiz-score" id="quiz-score">${correct} / ${total}</div>
        <div class="quiz-msg">${msg}</div>
        <div class="quiz-result-actions"><button type="button" class="btn ghost small" id="quiz-retry">🔄 다시 풀기</button></div>
        <div id="quiz-result-extra"></div>
      </div>`;
      $('#quiz-retry', container).addEventListener('click', start);
      if (!finished) { finished = true; onFinish({ correct: correct, total: total }, container); }
    }
    start();
  }
  function mountQuizLesson(root, L, act, finish) {
    const qs = act.questionIds.map((id) => D.questionBank.find((q) => q.id === id)).filter(Boolean);
    const wrap = document.createElement('div'); wrap.className = 'act act-quiz'; wrap.dataset.act = 'quiz';
    wrap.innerHTML = `<h3>⚡ ${esc(act.title)}</h3><p class="act-intro">${esc(act.intro)}</p><div id="quiz-root"></div>`;
    root.appendChild(wrap);
    mountQuiz($('#quiz-root', wrap), qs, {}, (res) => {
      finish({ perfect: res.correct === res.total, score: res.correct, total: res.total, summary: `핵심 퀴즈 ${res.correct}/${res.total} 정답` });
    });
  }
  function mountMythLesson(root, L, act, finish) {
    const qs = act.items.map((it, idx2) => ({ id: 'myth-' + idx2, type: 'ox', badge: '사실 / 거짓 판별', q: it.q, options: ['사실이에요 ✅', '거짓이에요 ❌'], answer: it.truth ? 0 : 1, explain: it.explain }));
    const wrap = document.createElement('div'); wrap.className = 'act act-quiz'; wrap.dataset.act = 'myth';
    wrap.innerHTML = `<h3>🔍 ${esc(act.title)}</h3><p class="act-intro">${esc(act.intro)}</p><div id="quiz-root"></div>`;
    root.appendChild(wrap);
    mountQuiz($('#quiz-root', wrap), qs, {}, (res) => {
      finish({ perfect: res.correct === res.total, score: res.correct, total: res.total, summary: `약 상식 판별 ${res.correct}/${res.total} 정답` });
    });
  }

  /* ───────────────────────── 순서 배열 게임(공용) ───────────────────────── */
  function makeOrderGame(container, items, opts) {
    let placed = 0, mistakes = 0, complete = false;
    const shuffled = shuffle(items.map((it) => Object.assign({}, it)));
    container.innerHTML = `<div class="order-game" data-order-game>
      <div class="sort-progress" id="og-progress">0 / ${items.length} 단계</div>
      <div class="order-slots" id="og-slots">${items.map((_, i) => `<span class="slot is-empty" data-slot="${i}">${i + 1}</span>`).join('')}</div>
      <div class="order-pool" id="og-pool">${shuffled.map((it) => `<button type="button" class="order-item" data-order="${it.order}"><span class="oi-tag">${esc(it.tag || ('단계 ' + it.order))}</span><span>${esc(it.text)}</span></button>`).join('')}</div>
      <div id="og-fb"></div><div id="og-result"></div>
    </div>`;
    const fb = $('#og-fb', container), res = $('#og-result', container), prog = $('#og-progress', container);
    $('#og-pool', container).addEventListener('click', (e) => {
      const btn = e.target.closest('.order-item'); if (!btn || btn.disabled || complete) return;
      const ord = +btn.dataset.order;
      if (ord === placed + 1) {
        placed++;
        btn.classList.add('is-placed'); btn.disabled = true;
        const slot = $('[data-slot="' + (placed - 1) + '"]', container);
        slot.classList.remove('is-empty');
        slot.textContent = placed + '. ' + (btn.querySelector('.oi-tag') ? btn.querySelector('.oi-tag').textContent : '');
        prog.textContent = placed + ' / ' + items.length + ' 단계';
        fb.innerHTML = `<div class="fb ok">✓ ${placed}번째 단계예요!</div>`;
        if (placed === items.length) {
          complete = true; fb.innerHTML = '';
          res.innerHTML = `<div class="fb ok"><b>🎉 순서 완성!</b>${mistakes ? ' (다시 시도 ' + mistakes + '번)' : ' 한 번에 모두 맞혔어요!'}</div>`;
          if (opts && opts.onComplete) opts.onComplete({ mistakes: mistakes });
        }
      } else {
        mistakes++;
        btn.classList.remove('shake'); void btn.offsetWidth; btn.classList.add('shake');
        fb.innerHTML = `<div class="fb warn">아직 순서가 아니에요. 지금은 <b>${placed + 1}번째</b> 단계를 골라야 해요.</div>`;
      }
    });
  }
  function mountOrder(root, L, act, finish) {
    root.innerHTML = `<div class="act act-order" data-act="order"><h3>🎯 ${esc(act.title)}</h3><p class="act-intro">${esc(act.intro)}</p><div id="og-root"></div></div>`;
    makeOrderGame($('#og-root', root), act.items, {
      onComplete: ({ mistakes }) => {
        let html = '';
        if (act.afterNote) html += `<div class="fb warn">💡 ${esc(act.afterNote)}</div>`;
        if (act.afterCards) html += `<div class="org-grid" style="margin-top:10px">${act.afterCards.map((c) => `<div class="org-card"><b>${c.icon} ${esc(c.title)}</b><small>${esc(c.body)}</small></div>`).join('')}</div>`;
        if (html) $('#og-result', root).insertAdjacentHTML('beforeend', html);
        finish({ perfect: mistakes <= 1, score: Math.max(1, act.items.length - mistakes), total: act.items.length, summary: `${act.items.length}단계 순서 완성 (다시 시도 ${mistakes}번)` });
        toast('순서 완성! 🎉');
      }
    });
  }

  /* ───────────────────────── 위치 탭 (공용) ───────────────────────── */
  function torsoSVG(spec) {
    return `<svg class="torso" viewBox="0 0 260 330" role="group" aria-label="인체 상반신 그림 — 구역을 탭하세요">
      <circle cx="130" cy="34" r="24" class="body-part"></circle>
      <rect x="119" y="56" width="22" height="16" rx="6" class="body-part"></rect>
      <path d="M70 86 Q130 66 190 86 L202 290 Q130 306 58 290 Z" class="body-part"></path>
      <rect x="36" y="92" width="26" height="140" rx="13" class="body-part"></rect>
      <rect x="198" y="92" width="26" height="140" rx="13" class="body-part"></rect>
      <line x1="130" y1="88" x2="130" y2="294" class="centerline"></line>
      ${spec.zones.map((z) => `<g class="zone" data-zone="${esc(z.id)}" role="button" tabindex="0" aria-label="${esc(z.label)} 구역"><rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="12"></rect><text x="${z.x + z.w / 2}" y="${z.y + z.h / 2}">${esc(z.label)}</text></g>`).join('')}
    </svg>`;
  }
  function mountPositionTap(container, spec, onSolved) {
    let solved = false, firstTry = true, wrongCount = 0;
    container.innerHTML = `<div class="pos-card" data-pos="1">
      <h4>💓 ${esc(spec.title)}</h4><p class="pos-prompt">${esc(spec.prompt)}</p>
      <div class="torso-wrap">${torsoSVG(spec)}</div>
      <div class="zone-legend"><span>인체 그림의 A·B·C·D 구역 중 올바른 곳을 직접 탭하세요.</span></div>
      <div class="pos-fb" id="pos-fb"></div>
    </div>`;
    const fb = $('#pos-fb', container);
    function handle(zone) {
      if (solved) return;
      const id = zone.dataset.zone; const z = spec.zones.find((x) => x.id === id);
      if (id === spec.correct) {
        solved = true; zone.classList.add('is-right');
        fb.innerHTML = `<div class="fb ok"><b>${esc(spec.success)}</b></div>`;
        const legend = $('.zone-legend', container);
        if (legend) legend.innerHTML = spec.zones.map((x) => `<span>${esc(x.label)} · ${esc(x.name)}</span>`).join('');
        onSolved({ firstTry: firstTry, wrongCount: wrongCount });
      } else {
        firstTry = false; wrongCount++;
        zone.classList.add('is-wrong');
        fb.innerHTML = `<div class="fb warn">❌ ${esc(z.hint || '다시 찾아보세요.')}</div>`;
        setTimeout(() => zone.classList.remove('is-wrong'), 900);
      }
    }
    $$('.zone', container).forEach((zone) => {
      zone.addEventListener('click', () => handle(zone));
      zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handle(zone); } });
    });
  }

  /* ───────────────────────── 14차시: 응급처치 매칭 + 하임리히 위치 탭 ───────────────────────── */
  function mountFirstAid(root, L, act, finish) {
    const done = { match: false, pos: false };
    const results = { matchPerfect: false, posFirstTry: true };
    let active = 'match', completed = false;
    root.innerHTML = `<div class="act act-firstaid" data-act="firstaid">
      <h3>💓 ${esc(act.title)}</h3><p class="act-intro">${esc(act.intro)}</p>
      <div class="stepper" id="fa-steps">
        <button type="button" class="step-btn is-active" data-stage="match">1️⃣ 상황 ↔ 처치 매칭</button>
        <button type="button" class="step-btn" data-stage="pos">2️⃣ 하임리히 위치 탭</button>
      </div>
      <div id="fa-stage"></div>
    </div>`;
    const steps = $$('#fa-steps .step-btn', root); const stage = $('#fa-stage', root);
    function updateSteps() { steps.forEach((b) => { const k = b.dataset.stage; b.classList.toggle('is-active', k === active); b.classList.toggle('is-done', !!done[k]); }); }
    function show(k) {
      active = k; updateSteps();
      if (k === 'match') {
        stage.innerHTML = `<h4>${esc(act.match.title)}</h4><div id="fa-match-root"></div>`;
        mountMatchInto($('#fa-match-root', stage), act.match, (res) => {
          results.matchPerfect = res.perfect; done.match = true; updateSteps();
          show('pos');
        });
      } else {
        stage.innerHTML = '<div id="fa-pos-root"></div><div class="stage-nav" id="fa-pos-nav"></div>';
        mountPositionTap($('#fa-pos-root', stage), act.positions.haimlich, (res) => {
          results.posFirstTry = res.firstTry; done.pos = true; updateSteps();
          $('#fa-pos-nav', stage).innerHTML = '<button type="button" class="btn primary small" id="fa-finished">✅ 응급처치 이론 완료!</button>';
          $('#fa-finished', stage).addEventListener('click', maybeFinish);
          maybeFinish();
        });
      }
    }
    function maybeFinish() {
      if (completed || !done.match || !done.pos) return;
      completed = true;
      const perfect = results.matchPerfect && results.posFirstTry;
      finish({ perfect: perfect, score: 2, total: 2, summary: '응급처치 매칭 · 하임리히 위치 탭 완료', stars: perfect ? 3 : 2 });
      toast('응급처치 활동 완료! 💓');
    }
    steps.forEach((b) => b.addEventListener('click', () => show(b.dataset.stage)));
    show('match');
  }

  /* ───────────────────────── 15차시: CPR 4단계 ───────────────────────── */
  function mountCpr(root, L, act, finish) {
    const stageOrder = ['order', 'pos', 'rhythm', 'practice'];
    const stageLabels = { order: '1️⃣ CPR 순서', pos: '2️⃣ 가슴압박 위치 탭', rhythm: '3️⃣ 30회 리듬 챌린지', practice: '4️⃣ 3인 1팀 실습 카드' };
    const done = { order: false, pos: false, rhythm: false, practice: false };
    const results = { orderMistakes: 0, posFirstTry: true, rhythmAcc: null, rhythmBpm: null, rhythmOk: false };
    let active = 'order', completed = false;

    root.innerHTML = `<div class="act act-cpr" data-act="cpr">
      <h3>🫀 ${esc(act.title)}</h3><p class="act-intro">${esc(act.intro)}</p>
      <div class="stepper" id="cpr-steps">${stageOrder.map((k, i) => `<button type="button" class="step-btn ${i === 0 ? 'is-active' : ''}" data-stage="${k}">${stageLabels[k]}</button>`).join('')}</div>
      <div id="cpr-stage"></div>
    </div>`;
    const stepBtns = $$('#cpr-steps .step-btn', root); const stage = $('#cpr-stage', root);
    function updateSteps() { stepBtns.forEach((b) => { const k = b.dataset.stage; b.classList.toggle('is-active', k === active); b.classList.toggle('is-done', !!done[k]); }); }
    function show(k) { active = k; updateSteps(); if (k === 'order') showOrder(); else if (k === 'pos') showPos(); else if (k === 'rhythm') showRhythm(); else showPractice(); }
    function addNext(key, label, id) {
      const nav = document.createElement('div'); nav.className = 'stage-nav';
      const b = document.createElement('button'); b.type = 'button'; b.className = 'btn primary small'; b.id = id || ('cpr-next-' + key); b.textContent = label;
      b.addEventListener('click', () => show(stageOrder[stageOrder.indexOf(key) + 1]));
      nav.appendChild(b); return nav;
    }
    function maybeFinish() {
      if (completed) return;
      if (!stageOrder.every((k) => done[k])) return;
      completed = true;
      const perfect = results.orderMistakes <= 1 && results.posFirstTry && results.rhythmOk;
      const score = [done.order, done.pos, results.rhythmOk, done.practice].filter(Boolean).length;
      finish({ perfect: perfect, score: score, total: 4, summary: `CPR 순서·위치·리듬 ${results.rhythmBpm}회/분(정확도 ${results.rhythmAcc}%)·3인 1팀 실습 완료` });
      toast('심폐소생술 활동 완료! 🫀');
    }
    function showOrder() {
      stage.innerHTML = '<div id="cpr-order"></div>';
      makeOrderGame($('#cpr-order', stage), act.order, {
        onComplete: ({ mistakes }) => {
          results.orderMistakes = mistakes; done.order = true; updateSteps();
          $('#cpr-order', stage).appendChild(addNext('order', '2️⃣ 가슴압박 위치 탭으로 →'));
        }
      });
    }
    function showPos() {
      stage.innerHTML = '<div id="cpr-pos"></div><div class="stage-nav" id="cpr-pos-nav"></div>';
      mountPositionTap($('#cpr-pos', stage), act.positions.cpr, (res) => {
        results.posFirstTry = res.firstTry; done.pos = true; updateSteps();
        $('#cpr-pos-nav', stage).replaceChildren(addNext('pos', '3️⃣ 30회 리듬 챌린지로 →'));
      });
    }
    function showRhythm() {
      const r = act.rhythm;
      stage.innerHTML = `<div class="rhythm" id="rhythm">
        <h4>🥁 30회 리듬 챌린지</h4>
        <p class="small muted">가슴압박은 1분에 100~120회! 아래 버튼을 30번 눌러 간격을 맞춰 보세요. 0.5~0.6초마다 누르면 ‘딱 좋아요’.</p>
        <div class="rhythm-start-row">
          <input id="rh-team" placeholder="모둠/닉네임 (예: 1모둠)" maxlength="20" aria-label="모둠 또는 닉네임">
          <button type="button" class="btn primary" id="rh-start">▶ 시작</button>
        </div>
        <div class="rhythm-stats">
          <span class="rhythm-stat">남은 횟수<b id="rh-count">${r.target}</b></span>
          <span class="rhythm-stat">정확도<b id="rh-acc">--</b></span>
          <span class="rhythm-stat">평균<b id="rh-bpm">--</b>회/분</span>
        </div>
        <div class="rhythm-fb" id="rh-fb">모둠 이름을 쓰고 [시작]을 눌러요!</div>
        <button type="button" class="tap-btn" id="rh-tap" disabled>가슴압박<br><span>눌러!</span></button>
        <div class="rhythm-result" id="rh-result"></div>
        <div class="leaderboard" id="rh-board"></div>
      </div>
      <div class="stage-nav" id="cpr-rh-nav"></div>`;
      const teamInput = $('#rh-team', stage);
      teamInput.value = lsGet('rh:team', rtCfg().room + ' 모둠');
      let running = false, times = [], good = 0;
      const tapBtn = $('#rh-tap', stage), fbEl = $('#rh-fb', stage), startBtn = $('#rh-start', stage);
      startBtn.addEventListener('click', () => {
        if (running) return;
        const team = teamInput.value.trim() || '1모둠'; lsSet('rh:team', team);
        running = true; times = []; good = 0; tapBtn.disabled = false; startBtn.disabled = true;
        fbEl.className = 'rhythm-fb ok'; fbEl.textContent = '시작! 박자에 맞춰 눌러요 (1 / ' + r.target + ')';
        updateCounters();
      });
      function updateCounters() {
        $('#rh-count', stage).textContent = String(Math.max(0, r.target - times.length));
        if (times.length > 1) {
          $('#rh-acc', stage).textContent = Math.round((good / (times.length - 1)) * 100) + '%';
          const avg = (times[times.length - 1] - times[0]) / (times.length - 1);
          $('#rh-bpm', stage).textContent = String(Math.round(60000 / avg));
        }
      }
      tapBtn.addEventListener('click', () => {
        if (!running) return;
        const now = performance.now(); times.push(now);
        if (times.length > 1) {
          const dt = now - times[times.length - 2]; let cls, txt;
          if (dt >= r.goodMinMs && dt <= r.goodMaxMs) { good++; cls = 'is-good'; txt = '딱 좋아요! 이 박자!'; fbEl.className = 'rhythm-fb ok'; }
          else if (dt < r.goodMinMs) { cls = 'is-fast'; txt = '빠름! 조금 천천히 🐇'; fbEl.className = 'rhythm-fb fast'; }
          else { cls = 'is-slow'; txt = '느림! 조금 더 힘차게 🐢'; fbEl.className = 'rhythm-fb slow'; }
          tapBtn.classList.remove('is-good', 'is-fast', 'is-slow'); tapBtn.classList.add(cls);
          fbEl.textContent = txt + ' (' + times.length + ' / ' + r.target + ')';
        }
        updateCounters();
        if (times.length >= r.target) { running = false; finishRhythm(); }
      });
      async function finishRhythm() {
        tapBtn.disabled = true;
        const avg = (times[times.length - 1] - times[0]) / (times.length - 1);
        const bpm = Math.round(60000 / avg); const acc = Math.round((good / (times.length - 1)) * 100);
        const inRange = bpm >= r.minBpm && bpm <= r.maxBpm;
        const verdict = bpm > r.maxBpm ? '빠름 🐇' : (bpm < r.minBpm ? '느림 🐢' : '딱 좋아요! 👏');
        results.rhythmAcc = acc; results.rhythmBpm = bpm; results.rhythmOk = inRange;
        done.rhythm = true; updateSteps();
        fbEl.className = 'rhythm-fb ' + (inRange ? 'ok' : (bpm > r.maxBpm ? 'fast' : 'slow'));
        fbEl.textContent = '30회 완료! ' + verdict;
        $('#rh-result', stage).innerHTML = `<div class="fb ${inRange ? 'ok' : 'warn'}"><b>30회 완료!</b> 정확도 ${acc}% · 평균 ${bpm}회/분 · ${verdict}</div>`;
        const team = teamInput.value.trim() || '1모둠';
        try { await rtSubmit({ lesson: L.no, nickname: team, message: '정확도 ' + acc + '% · 평균 ' + bpm + '회/분', kind: 'rhythm', score: acc }); } catch (e) {}
        refreshBoard();
        $('#cpr-rh-nav', stage).replaceChildren(addNext('rhythm', '4️⃣ 3인 1팀 실습 카드로 →'));
      }
      async function refreshBoard() {
        try { renderLeaderboard(await rtFetchBoard({ lesson: L.no, kind: 'rhythm' })); } catch (e) {}
      }
      function renderLeaderboard(list) {
        const box = $('#rh-board', stage); if (!box) return;
        const sorted = list.slice().sort((a, b) => (b.score || 0) - (a.score || 0) || new Date(a.ts) - new Date(b.ts)).slice(0, 8);
        if (!sorted.length) { box.innerHTML = '<h4>🏆 모둠 순위 보드</h4><div class="lb-empty">아직 기록이 없어요. 첫 번째 도전자가 되어 보세요!</div>'; return; }
        const medals = ['🥇', '🥈', '🥉'];
        box.innerHTML = `<h4>🏆 모둠 순위 보드 <span class="small muted">(승인된 기록 ${list.length}개 · 정확도 순)</span></h4>` + sorted.map((m, i) => `<div class="lb-row" data-lb-row><span class="lb-rank">${medals[i] || (i + 1)}</span><b>${esc(m.nickname)}</b><span class="pill">${m.score == null ? '' : (m.score + '%')}</span><span class="small muted">${esc(m.message)}</span></div>`).join('');
      }
      refreshBoard();
    }
    function showPractice() {
      const p = act.practice;
      stage.innerHTML = `<div class="practice-card" id="practice-card">
        <h4>${esc(p.title)}</h4><p class="practice-sub">${esc(p.subtitle)}</p>
        <div class="role-cards">${p.roles.map((r) => `<div class="role-card"><span class="rk">${r.mark}</span> <b>${esc(r.name)}</b><p>${esc(r.desc)}</p></div>`).join('')}</div>
        <div class="timer-box">
          <div class="timer-display" id="cpr-timer" aria-live="off">${pad2(Math.floor(p.timerSeconds / 60))}:${pad2(p.timerSeconds % 60)}</div>
          <button type="button" class="btn primary small" id="cpr-timer-start">▶ 2분 타이머 시작</button>
          <button type="button" class="btn ghost small" id="cpr-timer-demo">⏱ 10초 데모로 미리보기</button>
          <button type="button" class="btn ghost small" id="cpr-timer-reset">↺ 초기화</button>
          <div class="timer-msg" id="cpr-timer-msg"></div>
        </div>
        <ul class="practice-checks">${p.checks.map((c, i) => `<li><label><input type="checkbox" data-check="${i}"> <span>${i + 1}. ${esc(c)}</span></label></li>`).join('')}</ul>
        <p class="practice-note">짝(3인 팀)이 체크리스트를 확인해 준 뒤 완료 버튼을 눌러요.</p>
        <div style="text-align:center"><button type="button" class="btn stamp-btn" id="cpr-practice-done" disabled>✅ 3인 1팀 실습 완료</button></div>
        <div id="cpr-practice-fb"></div>
      </div>`;
      let timerId = null, remain = p.timerSeconds, timerDone = false;
      const disp = $('#cpr-timer', stage), msg = $('#cpr-timer-msg', stage), doneBtn = $('#cpr-practice-done', stage);
      const disp2 = () => { disp.textContent = pad2(Math.floor(Math.max(0, remain) / 60)) + ':' + pad2(Math.max(0, remain) % 60); };
      function updateBtn() {
        const checks = $$('input[data-check]', stage);
        doneBtn.disabled = !(timerDone && checks.every((c) => c.checked));
        msg.classList.toggle('is-done', timerDone);
      }
      function startTimer(seconds) {
        if (timerId) { clearInterval(timerId); timerId = null; }
        remain = seconds; timerDone = false; disp2(); msg.textContent = ''; msg.classList.remove('is-done');
        $('#cpr-timer-start', stage).disabled = true; $('#cpr-timer-demo', stage).disabled = true;
        timerId = makeInterval(() => {
          remain--; disp2();
          if (remain <= 0) {
            clearInterval(timerId); timerId = null; timerDone = true;
            $('#cpr-timer-start', stage).disabled = false; $('#cpr-timer-demo', stage).disabled = false;
            msg.textContent = seconds === p.demoSeconds ? '⏱ (10초 데모 완료) 실제로는 2분! 이제 다음 사람으로 교대하세요.' : '⏰ 2분 완료! 다음 사람으로 교대하세요 (②가 교대 신호를 보내요).';
            msg.classList.add('is-done'); updateBtn();
          }
        }, 1000);
      }
      $('#cpr-timer-start', stage).addEventListener('click', () => startTimer(p.timerSeconds));
      $('#cpr-timer-demo', stage).addEventListener('click', () => startTimer(p.demoSeconds));
      $('#cpr-timer-reset', stage).addEventListener('click', () => {
        if (timerId) { clearInterval(timerId); timerId = null; }
        remain = p.timerSeconds; timerDone = false; disp2(); msg.textContent = ''; msg.classList.remove('is-done');
        $('#cpr-timer-start', stage).disabled = false; $('#cpr-timer-demo', stage).disabled = false; updateBtn();
      });
      $$('input[data-check]', stage).forEach((c) => c.addEventListener('change', updateBtn));
      doneBtn.addEventListener('click', () => {
        done.practice = true; updateSteps();
        $('#cpr-practice-fb', stage).innerHTML = '<div class="fb ok"><b>🎉 3인 1팀 2분 교대 실습 완료!</b> 마네킹·애니 앞에서 역할을 바꿔 가며 다시 한 번 실습해 보세요.</div>';
        doneBtn.disabled = true; fireworks();
        const nav = document.createElement('div'); nav.className = 'stage-nav'; nav.innerHTML = '<span class="pill">✅ 1~4단계 모두 완료!</span>';
        stage.appendChild(nav); maybeFinish();
      });
      updateBtn();
    }
    stepBtns.forEach((b) => b.addEventListener('click', () => show(b.dataset.stage)));
    show('order');
  }

  /* ───────────────────────── 17차시: 3×3 건강 빙고 ───────────────────────── */
  const BINGO_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  function bingoLines(doneSet) { return BINGO_LINES.filter((line) => line.every((i) => doneSet.has(i))); }
  function rewardFor(n) { return D.meta.bingoRewards.find((r) => n >= r.min && n <= r.max) || null; }

  function mountBingo(root, L, act, finish) {
    const cells = act.cells;
    const rec0 = getLessonRec(L.no);
    const bingo = Object.assign({ done: [], pledge: null }, (rec0.extra && rec0.extra.bingo) || {});
    const doneSet = new Set(bingo.done || []);
    const pledge = bingo.pledge ? Object.assign({ habit: '', value: '', line: '' }, bingo.pledge) : { habit: '', value: '', line: '' };
    let activeCellId = null, finished = false;

    function saveBingo() {
      patchLessonRec(L.no, { extra: Object.assign({}, getLessonRec(L.no).extra || {}, { bingo: { done: Array.from(doneSet), pledge: pledge } }) });
    }
    root.innerHTML = `<div class="act act-bingo" data-act="bingo">
      <h3>🏁 ${esc(act.title)}</h3><p class="act-intro">${esc(act.intro)}</p>
      <div class="bingo-top"><div class="bingo-status" id="bingo-status" data-testid="bingo-status"></div><div class="bingo-reward" id="bingo-reward" data-testid="bingo-reward"></div></div>
      <div class="bingo-grid" id="bingo-grid" data-lines="0">${cells.map((c, i) => { const u = unitOf(c.unit); return `<button type="button" class="bingo-cell c-${u.color}" data-cell="${c.id}" aria-label="${i + 1}번 칸 ${esc(c.label)}"><span class="bc-num">${i + 1}</span><span class="bc-tag">${esc(c.tag)}</span><span class="bc-label">${esc(c.label)}</span></button>`; }).join('')}</div>
      <details class="bingo-rules"><summary>📏 빙고 도장 기준 보기</summary>
        <div class="reward-table">${D.meta.bingoRewards.map((r) => `<div class="reward-row"><span>${r.medal}</span><span>빙고 ${r.min}${r.min === r.max ? '' : '~' + r.max}줄</span><b>${esc(r.label)}</b><span class="small muted">(${esc(r.name)})</span></div>`).join('')}</div>
        <p class="small" style="margin:6px 0 0">가로 3줄 + 세로 3줄 + 대각선 2줄 = 최대 8빙고! 모든 9칸을 채우면 8빙고 · 🏆 마스터 도장 4개예요.</p>
      </details>
      <div id="bingo-panel"></div><div id="pledge-root"></div><div id="cert-root"></div>
    </div>`;

    function updateBoard() {
      const lines = bingoLines(doneSet); const lineCells = new Set(); lines.forEach((ln) => ln.forEach((i) => lineCells.add(i)));
      const reward = rewardFor(lines.length);
      $('#bingo-status', root).textContent = `완료 ${doneSet.size} / ${cells.length}칸 · 빙고 ${lines.length}줄`;
      $('#bingo-grid', root).dataset.lines = String(lines.length);
      $('#bingo-reward', root).textContent = reward ? `${reward.medal} ${reward.label}` : '빙고를 완성해 도장을 받아요!';
      $$('.bingo-cell', root).forEach((b) => {
        const id = +b.dataset.cell;
        b.classList.toggle('is-done', doneSet.has(id));
        b.classList.toggle('is-line', lineCells.has(id));
        b.classList.toggle('is-active', activeCellId === id);
      });
      if (doneSet.size === cells.length) renderPledge();
      updateCert();
    }
    function completeCell(cell) {
      if (doneSet.has(cell.id)) return;
      const before = bingoLines(doneSet).length;
      doneSet.add(cell.id); saveBingo();
      const after = bingoLines(doneSet).length;
      updateBoard();
      const elc = $(`.bingo-cell[data-cell="${cell.id}"]`, root);
      if (elc) { elc.classList.remove('bpop'); void elc.offsetWidth; elc.classList.add('bpop'); }
      if (after > before) { toast('🎉 빙고! ' + after + '줄 완성 — ' + (rewardFor(after) ? rewardFor(after).medal + ' ' + rewardFor(after).label : '')); if (window.navigator && navigator.vibrate) { try { navigator.vibrate(40); } catch (e) {} } }
      else toast('✅ 칸 완료!');
      $('#bingo-panel', root).innerHTML = `<div class="bingo-panel"><h4>${esc(cell.label)}</h4><div class="fb ok"><b>${esc(cell.explain)}</b></div><div class="small muted" style="margin-top:6px">✅ 칸 완료! 다른 칸을 눌러 이어서 도전해요.</div></div>`;
      if (doneSet.size === cells.length) { toast('🏆 9칸 완성! 아래에서 나만의 건강 선언문을 완성해요'); const pr = $('#pledge-root', root); if (pr) pr.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    }
    function openMission(cell) {
      activeCellId = cell.id;
      updateBoard();
      const panel = $('#bingo-panel', root);
      if (doneSet.has(cell.id)) { panel.innerHTML = `<div class="bingo-panel"><h4>${esc(cell.label)}</h4><div class="fb ok">이미 완료한 칸이에요 ✅ — <b>${esc(cell.explain)}</b></div></div>`; return; }
      if (cell.kind === 'order') {
        const items = shuffle(cell.items.map((t, i) => ({ text: t, order: i + 1 })));
        let placed = 0;
        panel.innerHTML = `<div class="bingo-panel" data-mission="order" data-cell="${cell.id}">
          <h4>🎯 ${esc(cell.label)}</h4><p class="small muted">${esc(cell.prompt)}</p>
          <div class="order-pool" id="bm-pool">${items.map((it) => `<button type="button" class="order-item" data-order="${it.order}"><span class="oi-tag">${it.order}번째?</span><span>${esc(it.text)}</span></button>`).join('')}</div>
          <div id="bm-fb"></div></div>`;
        $('#bm-pool', panel).addEventListener('click', (e) => {
          const b = e.target.closest('.order-item'); if (!b || b.disabled) return;
          if (+b.dataset.order === placed + 1) {
            placed++; b.classList.add('is-placed'); b.disabled = true;
            $('#bm-fb', panel).innerHTML = `<div class="fb ok">✓ ${placed}번째 단계예요!</div>`;
            if (placed === 4) completeCell(cell);
          } else {
            b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
            $('#bm-fb', panel).innerHTML = `<div class="fb warn">아직 순서가 아니에요. ${placed + 1}번째 단계를 골라요.</div>`;
          }
        });
      } else {
        const isOx = cell.kind === 'ox';
        panel.innerHTML = `<div class="bingo-panel" data-mission="${esc(cell.kind)}" data-cell="${cell.id}">
          <h4>❓ ${esc(cell.label)}</h4><p class="small muted">${esc(cell.prompt)}</p>
          <div class="quiz-opts">${(isOx ? ['⭕ O (맞아요)', '❌ X (아니에요)'] : cell.options).map((o, k) => `<button type="button" class="opt-btn" data-mopt="${k}">${isOx ? esc(o) : (k + 1) + '. ' + esc(o)}</button>`).join('')}</div>
          <div id="bm-fb"></div></div>`;
        $$('[data-mopt]', panel).forEach((b) => b.addEventListener('click', () => {
          const k = +b.dataset.mopt;
          if (k === cell.answer) {
            $$('[data-mopt]', panel).forEach((x, idx2) => { x.disabled = true; if (idx2 === cell.answer) x.classList.add('is-correct'); });
            completeCell(cell);
          } else {
            b.classList.add('is-wrong'); b.disabled = true;
            $('#bm-fb', panel).innerHTML = '<div class="fb warn">❌ 아쉬워요! 다시 생각해 보고 골라 보세요.</div>';
          }
        }));
      }
      panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    $('#bingo-grid', root).addEventListener('click', (e) => {
      const b = e.target.closest('.bingo-cell'); if (!b) return;
      const cell = cells.find((c) => c.id === +b.dataset.cell); if (cell) openMission(cell);
    });

    function renderPledge() {
      const box = $('#pledge-root', root); if (!box || box.dataset.rendered === '1') return;
      box.dataset.rendered = '1';
      box.innerHTML = `<div class="pledge-box" id="pledge-box">
        <h4>✍️ ${esc(act.pledge.title)}</h4>
        <p class="small muted">9칸 빙고 완성! 마지막으로 나만의 건강 선언문을 완성하고 인증 카드를 받아요.</p>
        <p class="pledge-line">${esc(act.pledge.habitLabel)}</p>
        <div class="chips" id="pl-habit">${act.pledge.habitChips.map((c) => `<button type="button" class="chip-btn ${pledge.habit === c ? 'is-picked' : ''}" data-habit="${esc(c)}">${esc(c)}</button>`).join('')}</div>
        <p class="pledge-line">${esc(act.pledge.valueLabel)}</p>
        <div class="chips" id="pl-value">${act.pledge.valueChips.map((c) => `<button type="button" class="chip-btn ${pledge.value === c ? 'is-picked' : ''}" data-value="${esc(c)}">${esc(c)}</button>`).join('')}</div>
        <p class="pledge-line">${esc(act.pledge.lineLabel)}</p>
        <input class="field" id="pl-line" maxlength="80" placeholder="${esc(act.pledge.linePlaceholder)}" value="${esc(pledge.line || '')}" aria-label="나만의 건강 선언 한 줄">
        <div style="text-align:center;margin-top:12px"><button type="button" class="btn primary" id="pl-done">✍️ 나의 건강 선언문 완성!</button></div>
        <div class="fb warn" id="pl-hint" style="display:none"></div>
      </div>`;
      $$('[data-habit]', box).forEach((b) => b.addEventListener('click', () => { pledge.habit = b.dataset.habit; $$('[data-habit]', box).forEach((x) => x.classList.toggle('is-picked', x === b)); }));
      $$('[data-value]', box).forEach((b) => b.addEventListener('click', () => { pledge.value = b.dataset.value; $$('[data-value]', box).forEach((x) => x.classList.toggle('is-picked', x === b)); }));
      $('#pl-line', box).addEventListener('input', (e) => { pledge.line = e.target.value; });
      $('#pl-done', box).addEventListener('click', () => {
        const line = (pledge.line || '').trim();
        const miss = [];
        if (!pledge.habit) miss.push('약속할 습관을 골라요');
        if (!pledge.value) miss.push('지킬 마음가짐을 골라요');
        if (line.length < 2) miss.push('나에게 남기는 한 줄을 2자 이상 적어요');
        const hint = $('#pl-hint', box);
        if (miss.length) { hint.style.display = 'block'; hint.textContent = '아직 비어 있어요: ' + miss.join(' · '); return; }
        pledge.line = line; saveBingo(); updateCert(); fireworks();
        toast('선언문 완성! 인증 카드를 확인해요 🏆');
        maybeFinish();
      });
    }
    function certSummaryText() {
      const lines = bingoLines(doneSet).length; const reward = rewardFor(lines);
      const dateStr = new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
      return '[중1 보건 17차시 완주 인증]\n' + dateStr + '\n3×3 건강 빙고: ' + doneSet.size + '/9칸 · ' + lines + '빙고 · ' + reward.medal + ' ' + reward.label +
        '\n나의 건강 선언문: 나는 ' + pledge.habit + '을(를) 약속합니다. 나는 ' + pledge.value + '. ' + pledge.line +
        '\n완료 차시: ' + countDoneLessons() + '/17 · ⭐ ' + totalStars() + '/51';
    }
    function updateCert() {
      const certRoot = $('#cert-root', root); if (!certRoot) return;
      const ready = doneSet.size === cells.length && pledge.habit && pledge.value && (pledge.line || '').trim().length >= 2;
      if (!ready) { certRoot.innerHTML = ''; return; }
      const lines = bingoLines(doneSet).length; const reward = rewardFor(lines);
      const dateStr = new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
      certRoot.innerHTML = `<div class="cert-card" data-testid="cert-card" id="cert-card">
        <h4 class="cert-title">🏆 건강 마스터 인증 카드</h4>
        <div class="cert-date">${esc(dateStr)} · 중1 보건 17차시 완주</div>
        <div class="cert-badge">${reward.medal}</div>
        <div><b>3×3 건강 빙고 ${doneSet.size}/9칸 · ${lines}빙고</b></div>
        <div class="pill" style="margin-top:4px">${reward.medal} ${esc(reward.label)} (${esc(reward.name)})</div>
        <div class="cert-lines"><div>나는 <b>${esc(pledge.habit)}</b>을(를) 약속합니다.</div><div>나는 <b>${esc(pledge.value)}</b>.</div><div>“${esc(pledge.line)}”</div></div>
        <div class="cert-stats"><span class="pill">완료 차시 ${countDoneLessons()}/17</span><span class="pill">⭐ ${totalStars()}/51</span><span class="pill">✅ 도장 ${countDoneLessons()}개</span></div>
        <div class="cert-actions"><button type="button" class="btn primary small" id="cert-copy">📋 요약 복사</button><button type="button" class="btn ghost small" id="cert-img">🖼 이미지로 저장</button></div>
        <p class="small muted" style="margin-top:8px">📸 화면을 캡처해 보관해도 좋아요!</p>
        <div class="cert-summary" id="cert-summary" hidden></div>
      </div>`;
      $('#cert-copy', certRoot).addEventListener('click', async () => {
        const txt = certSummaryText();
        try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(txt); toast('요약을 복사했어요! 📋'); return; } } catch (e) {}
        const sum = $('#cert-summary', certRoot); sum.hidden = false; sum.textContent = txt;
        toast('요약을 펼쳤어요. 길게 눌러 복사해 주세요.');
      });
      $('#cert-img', certRoot).addEventListener('click', () => saveCertImage(lines, reward));
    }
    function saveCertImage(lines, reward) {
      try {
        const cv = document.createElement('canvas'); cv.width = 760; cv.height = 1000;
        const ctx = cv.getContext('2d');
        const g = ctx.createLinearGradient(0, 0, 760, 1000);
        g.addColorStop(0, '#FFF9DC'); g.addColorStop(.55, '#E7FBF3'); g.addColorStop(1, '#E7F3FF');
        ctx.fillStyle = g; ctx.fillRect(0, 0, 760, 1000);
        ctx.strokeStyle = '#D8C36A'; ctx.lineWidth = 6; ctx.setLineDash([14, 10]); ctx.strokeRect(26, 26, 708, 948); ctx.setLineDash([]);
        ctx.fillStyle = '#173B38'; ctx.textAlign = 'center';
        ctx.font = '700 46px Jua, Pretendard, sans-serif'; ctx.fillText('🏆 건강 마스터 인증 카드', 380, 120);
        ctx.font = '500 24px Pretendard, sans-serif'; ctx.fillStyle = '#54716C';
        ctx.fillText(new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }) + ' · 중1 보건 17차시 완주', 380, 164);
        ctx.font = '120px sans-serif'; ctx.fillText(reward.medal, 380, 320);
        ctx.fillStyle = '#173B38'; ctx.font = '700 36px Jua, Pretendard, sans-serif';
        ctx.fillText('3×3 건강 빙고 ' + doneSet.size + '/9칸 · ' + lines + '빙고', 380, 400);
        ctx.font = '700 30px Pretendard, sans-serif'; ctx.fillStyle = '#0B7C70';
        ctx.fillText(reward.medal + ' ' + reward.label + ' (' + reward.name + ')', 380, 448);
        ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = '#D5EAE4'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.roundRect(70, 500, 620, 260, 26); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#173B38'; ctx.textAlign = 'left'; ctx.font = '700 30px Pretendard, sans-serif';
        const wrap = (text, x, y, maxW, lh) => { let line = ''; for (const w of text.split('')) { if (ctx.measureText(line + w).width > maxW) { ctx.fillText(line, x, y); y += lh; line = w; } else line += w; } ctx.fillText(line, x, y); return y + lh; };
        let y = 560;
        y = wrap('나는 ' + pledge.habit + '을(를) 약속합니다.', 100, y, 560, 42);
        y = wrap('나는 ' + pledge.value + '.', 100, y, 560, 42);
        y = wrap('“' + pledge.line + '”', 100, y, 560, 42);
        ctx.textAlign = 'center'; ctx.font = '600 24px Pretendard, sans-serif'; ctx.fillStyle = '#54716C';
        ctx.fillText('완료 차시 ' + countDoneLessons() + '/17차시 · ⭐ ' + totalStars() + '/51 · ✅ 도장 ' + countDoneLessons() + '개', 380, 840);
        ctx.fillText('지구문화사 「보건」 차례 기반 · 2022 개정 교육과정', 380, 890);
        const a = document.createElement('a'); a.download = '중1보건-17차시-인증카드.png'; a.href = cv.toDataURL('image/png');
        document.body.appendChild(a); a.click(); a.remove();
        toast('인증 카드 이미지를 저장했어요 🖼');
      } catch (e) { toast('이미지 저장이 어려워요. 화면을 캡처해 주세요 📸'); }
    }
    function maybeFinish() {
      if (finished) return;
      if (doneSet.size === cells.length && pledge.habit && pledge.value && (pledge.line || '').trim().length >= 2) {
        finished = true;
        const lines = bingoLines(doneSet).length; const reward = rewardFor(lines);
        finish({ perfect: true, stars: 3, score: 3, total: 3, summary: `3×3 빙고 ${lines}줄 · ${reward.medal} ${reward.label}` });
      }
    }
    const onStamp = () => { const cr = $('#cert-root', root); if (cr && cr.innerHTML) updateCert(); };
    document.addEventListener('mh17:stamp', onStamp);
    onCleanup(() => document.removeEventListener('mh17:stamp', onStamp));
    updateBoard();
    if (doneSet.size === cells.length) maybeFinish();
  }

  /* ───────────────────────── 실시간: 생각 스펙트럼(학생) ───────────────────────── */
  function dotPlotHTML(votes) {
    const bins = Array.from({ length: 20 }, () => []);
    votes.forEach((v) => { const s = Math.max(0, Math.min(100, Number(v.score) || 0)); bins[Math.min(19, Math.floor(s / 5))].push(v); });
    return `<div class="spectrum-plot" data-testid="spectrum-plot" data-dots="${votes.length}">
      <div class="sp-cols">${bins.map((b, i) => `<div class="sp-col" title="${i * 5}~${i * 5 + 4}점"><div>${b.map((v) => `<span class="sp-dot" title="${esc(v.nickname)} · ${Number(v.score)}점"></span>`).join('')}</div></div>`).join('')}</div>
      <div class="sp-axis"><span>0점</span><span>50점</span><span>100점</span></div>
    </div>`;
  }
  function mountSpectrum(container, L, sp) {
    let saved = lsGet('sp:' + L.no, null); let votes = [];
    function render() {
      const cfg = rtCfg();
      const s = saved ? saved.score : 50;
      container.innerHTML = `<div class="act act-spectrum sp-vote" data-act="spectrum">
        <div class="sp-statement">Q. ${esc(sp.statement)}</div>
        <div class="sp-slider-row"><span>0<br>${esc(sp.lowLabel)}</span><input type="range" id="sp-slider" min="0" max="100" step="1" value="${s}" aria-label="생각 스펙트럼 0에서 100"><span style="text-align:right">100<br>${esc(sp.highLabel)}</span></div>
        <div class="sp-val" id="sp-val" data-testid="sp-val">${s}</div>
        <div class="chips" id="sp-quick" style="justify-content:center">${[0, 25, 50, 75, 100].map((v) => `<button type="button" class="chip-btn" data-sp-v="${v}">${v}</button>`).join('')}</div>
        <label class="pledge-line" for="sp-nick">닉네임 (예: 3조-토끼)</label>
        <input class="field" id="sp-nick" placeholder="닉네임" value="${esc(cfg.nickname || '')}" maxlength="20">
        <label class="pledge-line" for="sp-reason">${esc(sp.reasonPrompt || '이유를 한 줄로 적어요')}</label>
        <input class="field" id="sp-reason" placeholder="${esc(sp.reasonPlaceholder || '한 줄 이유')}" maxlength="80">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button type="button" class="btn primary" id="sp-send">🎚️ 내 생각 보내기</button>
          <span class="small muted" id="sp-status">${cfg.url ? '🟢 서버 연결됨 · 승인 후 보드에 떠요' : '🧪 데모 모드 · 승인 후 보드에 떠요'}</span>
        </div>
        ${saved ? `<div class="fb ok" data-testid="sp-saved">내가 보낸 의견: <b>${saved.score}점</b> · ${esc(saved.reason)} <span class="small muted">(${saved.status === 'approved' ? '승인됨' : '승인 대기'})</span></div>` : ''}
        <div id="sp-plot-mini"></div>
      </div>`;
      const slider = $('#sp-slider', container), valEl = $('#sp-val', container);
      slider.addEventListener('input', () => { valEl.textContent = slider.value; });
      $$('#sp-quick .chip-btn', container).forEach((b) => b.addEventListener('click', () => { slider.value = b.dataset.spV; valEl.textContent = slider.value; }));
      $('#sp-send', container).addEventListener('click', send);
      renderMini();
    }
    function renderMini() {
      const box = $('#sp-plot-mini', container); if (!box) return;
      box.innerHTML = `<div class="sp-lines"><span>지금까지 승인된 의견 ${votes.length}개</span><span>0 (${esc(sp.lowLabel)}) ↔ 100 (${esc(sp.highLabel)})</span></div>` + dotPlotHTML(votes);
    }
    async function refreshVotes() { try { votes = await rtFetchBoard({ lesson: L.no, kind: 'spectrum' }); renderMini(); } catch (e) {} }
    async function send() {
      const score = +$('#sp-slider', container).value;
      const nickname = $('#sp-nick', container).value.trim();
      const reason = $('#sp-reason', container).value.trim();
      if (nickname.length < 1) { toast('닉네임을 먼저 적어 주세요 (예: 3조-토끼)'); return; }
      if (reason.length < 2) { toast('이유를 한 줄 적어 주세요'); return; }
      const btn = $('#sp-send', container); btn.disabled = true;
      try {
        const res = await rtSubmit({ lesson: L.no, nickname: nickname, message: reason, kind: 'spectrum', score: score });
        rtSaveCfg({ nickname: nickname });
        saved = { score: score, reason: reason, status: res.status, ts: Date.now() };
        lsSet('sp:' + L.no, saved);
        toast(res.status === 'approved' ? '전송 완료! 전자칠판에 바로 떠요' : '전송 완료! 선생님 승인 후 전자칠판에 떠요');
        render(); refreshVotes();
      } catch (e) {
        toast('전송 실패 — 잠시 후 다시 시도해 주세요');
        const st = $('#sp-status', container); if (st) st.textContent = '⚠️ 전송 실패: ' + (e.message || 'error');
        btn.disabled = false;
      }
    }
    render(); refreshVotes(); makeInterval(refreshVotes, 6000);
  }

  /* ───────────────────────── 실시간: 4인 협동 단서 퍼즐 ───────────────────────── */
  function mountPuzzle(container, L, pz) {
    const answersNorm = pz.answers.map(norm);
    let team = lsGet('pzteam', rtCfg().room + ' 모둠');
    let activeRole = 'A';
    let roles = []; let cleared = false; let busy = false;
    const demoState = pzDemoGet(L.no, team);
    if (!rtIsLive() && demoState.cleared) cleared = true;

    function draw() {
      const roleKeys = ['A', 'B', 'C', 'D'];
      const clue = pz.roles[activeRole];
      container.innerHTML = `<div class="act act-puzzle" data-act="puzzle">
        <div class="fb warn" style="margin-top:0">${esc(pz.intro)}</div>
        <div class="rhythm-start-row" style="margin-top:10px">
          <input id="pz-team" value="${esc(team)}" maxlength="20" aria-label="모둠 이름" placeholder="모둠 이름 (예: 1모둠)">
          <button type="button" class="btn ghost small" id="pz-team-go">모둠 바꾸기</button>
        </div>
        <div class="scene-tabs" id="pz-roles" role="tablist">
          ${roleKeys.map((k) => `<button type="button" class="scene-tab ${k === activeRole ? 'is-active' : ''} ${roles.indexOf(k) >= 0 ? 'is-done' : ''}" data-role="${k}" role="tab" aria-selected="${k === activeRole}">${k}</button>`).join('')}
        </div>
        <div class="scene-situation" id="pz-clue" data-testid="pz-clue"><b>${esc(clue.label)}</b> — ${esc(clue.clue)}</div>
        <p class="small muted" style="margin:6px 0 0">🔒 지금은 <b>${activeRole}</b> 역할의 단서 1장만 보여요. 다른 역할 친구에게 말로 알려 주고, 한 사람이 팀 정답을 제출해요.</p>
        <div class="chips" id="pz-progress" style="margin-top:8px">${roleKeys.map((k) => `<span class="pill" data-role-chip="${k}">${roles.indexOf(k) >= 0 ? '✅' : '⬜'} ${k}</span>`).join('')}<span class="pill">참여 ${roles.length}/4</span></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
          <button type="button" class="btn soft small" id="pz-join" ${roles.indexOf(activeRole) >= 0 ? 'disabled' : ''}>${roles.indexOf(activeRole) >= 0 ? '✅ ' + activeRole + ' 역할 참여 완료' : '✅ ' + activeRole + ' 역할로 참여 완료'}</button>
        </div>
        <div class="plan-step" style="margin-top:10px">
          <h4>🧩 팀 정답 제출</h4>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <input class="field" style="flex:1 1 180px" id="pz-answer" placeholder="4명의 단서를 모아 정답을 적어요" maxlength="30" aria-label="팀 정답">
            <button type="button" class="btn primary" id="pz-submit">제출</button>
          </div>
          <div id="pz-fb"></div>
        </div>
        <div id="pz-clear"></div>
        <p class="small muted" style="margin-top:8px">${rtIsLive() ? '🟢 실시간 서버 연결됨 — 역할별 참여가 모둠에 기록돼요.' : '🧪 데모 모드 — A~D 탭을 바꿔 가며 4명처럼 체험해 볼 수 있어요.'}</p>
      </div>`;
      wire(); renderClear();
    }
    function renderClear() {
      const el = $('#pz-clear', container); if (!el) return;
      el.innerHTML = cleared ? `<div class="fb ok" data-testid="pz-clear" style="font-size:1.05rem"><b>🎉 모둠 클리어! 4명 모두 완료 — 정답: ${esc(pz.answerDisplay)}</b><br><span class="small">${esc(pz.hint || '')}</span></div>` : '';
    }
    function wire() {
      $$('#pz-roles .scene-tab', container).forEach((b) => b.addEventListener('click', () => { activeRole = b.dataset.role; draw(); }));
      $('#pz-team-go', container).addEventListener('click', async () => { const v = $('#pz-team', container).value.trim(); if (!v) return; team = v; lsSet('pzteam', team); await reloadTeam(); draw(); });
      $('#pz-join', container).addEventListener('click', async () => {
        if (busy) return; busy = true;
        try {
          if (rtIsLive()) roles = await rtPuzzleJoin(L.no, team, activeRole);
          else { const st = pzDemoGet(L.no, team); if (st.roles.indexOf(activeRole) < 0) st.roles.push(activeRole); pzDemoSet(L.no, team, st); roles = st.roles.slice(); }
          toast(activeRole + ' 역할 참여 완료! (' + roles.length + '/4)');
          draw();
        } catch (e) { toast('참여 기록 실패 — 다시 시도해 주세요'); }
        finally { busy = false; }
      });
      $('#pz-submit', container).addEventListener('click', async () => {
        const ans = $('#pz-answer', container).value.trim();
        const fb = $('#pz-fb', container);
        if (ans.length < 1) { toast('팀 정답을 적어 주세요'); return; }
        if (answersNorm.indexOf(norm(ans)) < 0) { fb.innerHTML = '<div class="fb warn">❌ 아직 정답이 아니에요. 4명의 단서를 다시 모아 보세요!</div>'; return; }
        if (roles.length < 4) { fb.innerHTML = `<div class="fb warn">🎯 정답이에요! 아직 참여하지 않은 역할이 있어요 (${roles.length}/4). A~D 역할을 모두 완료해 주세요.</div>`; return; }
        cleared = true;
        if (!rtIsLive()) { const st = pzDemoGet(L.no, team); st.cleared = true; st.roles = roles.slice(); pzDemoSet(L.no, team, st); }
        fb.innerHTML = `<div class="fb ok">🎯 정답! 정답은 <b>${esc(pz.answerDisplay)}</b> — ${esc(pz.hint || '')}</div>`;
        renderClear(); fireworks();
        toast('🎉 모둠 클리어! 4명 모두 완료!');
      });
    }
    async function reloadTeam() {
      try {
        if (rtIsLive()) { roles = await rtFetchTeam(L.no, team); cleared = false; }
        else { const st = pzDemoGet(L.no, team); roles = st.roles || []; cleared = !!st.cleared; }
      } catch (e) { roles = []; }
    }
    reloadTeam().then(() => { if (container.isConnected) draw(); });
  }

  /* ───────────────────────── 랜덤 복습 퀴즈 ───────────────────────── */
  function renderRandom() {
    const best = lsGet('quizBest', null);
    app.innerHTML = `<div class="lesson-view">
      <div class="page-head">
        <p class="eyebrow">🎲 랜덤 복습</p>
        <h1>랜덤 복습 퀴즈 · 10문제</h1>
        <p>1~17차시에서 무작위로 10문제가 나와요. 문제를 고르면 바로 채점과 친절한 해설이 나와요.</p>
        <div class="plan-summary">
          <span class="pill">최고 기록 <b id="random-best">${best ? best.score + ' / ' + best.total : '아직 없음'}</b></span>
          <span class="pill">문제 은행 ${D.questionBank.length}문항</span>
        </div>
        <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn primary" id="random-start">▶ 10문제 도전 시작!</button><a class="btn ghost" href="#/">🏠 홈</a></div>
      </div>
      <div id="random-root" style="margin-top:16px"></div>
    </div>`;
    $('#random-start').addEventListener('click', startRandomQuiz);
  }
  function startRandomQuiz() {
    const qs = shuffle(D.questionBank).slice(0, 10);
    const root = $('#random-root');
    root.innerHTML = '<div class="act"><h3>🎲 10문제 도전</h3><div id="random-quiz"></div></div>';
    mountQuiz($('#random-quiz'), qs, { mode: 'random' }, (res, container) => {
      const prev = lsGet('quizBest', null);
      if (!prev || res.correct > prev.score) { lsSet('quizBest', { score: res.correct, total: res.total, at: Date.now() }); toast('🏅 최고 기록 갱신!'); }
      const bestNow = Math.max(res.correct, prev ? prev.score : 0);
      const extra = $('#quiz-result-extra', container);
      if (extra) {
        extra.innerHTML = `<div class="pill" style="margin-top:8px">최고 기록 ${bestNow} / 10</div><div style="margin-top:10px"><button type="button" class="btn primary small" id="random-again">🎲 다시 10문제 도전</button></div>`;
        const again = $('#random-again', container); if (again) again.addEventListener('click', startRandomQuiz);
      }
      const rb = $('#random-best'); if (rb) rb.textContent = bestNow + ' / 10';
    });
  }

  /* ───────────────────────── 앱 정보 ───────────────────────── */
  function renderAbout() {
    app.innerHTML = `<div class="lesson-view">
      <div class="page-head">
        <p class="eyebrow">ℹ️ 앱 정보</p>
        <h1>중1 보건 17차시</h1>
        <p>${esc(D.meta.tagline)} · v${esc(D.meta.version)}</p>
        <div class="plan-summary"><span class="pill">17차시</span><span class="pill">활동 17종</span><span class="pill">실시간 협동 4종 (카톡·스펙트럼·퍼즐·리듬)</span><span class="pill">PWA + 단일 파일</span></div>
      </div>
      <section class="lesson-section"><div class="act">
        <h3>📘 무엇을 바탕으로 만들었나요?</h3>
        <p class="small">${esc(D.meta.textbook)} · ${esc(D.meta.edition)}</p>
        <div class="fb warn">${esc(D.meta.scopeNote)}</div>
        <p class="small muted" style="margin-top:8px">쪽수는 공개 전시본 차례에 표기된 <b>소단원 시작 쪽수</b>만 적었고, 차례에 없는 세부 쪽수는 추측하지 않았어요.</p>
        <h4 style="margin-top:12px">확인한 출처</h4>
        <div class="org-grid">${D.meta.sources.map((s) => `<div class="org-card"><b><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a></b></div>`).join('')}</div>
      </div></section>
      <section class="lesson-section"><div class="act">
        <h3>⚡ 차시별 활동 유형</h3>
        <div class="org-grid">${D.lessons.map((l) => `<div class="org-card"><b>${l.no}차시 · ${l.typeEmoji} ${esc(l.title)}</b><small>${esc(l.lessonType)}</small></div>`).join('')}</div>
      </div></section>
      <section class="lesson-section"><div class="act">
        <h3>💾 학습 기록과 실시간 활동</h3>
        <p class="small">도장·별·다짐·빙고·스펙트럼 기록은 이 기기의 브라우저(<code>localStorage</code>)에만 저장돼요. 카톡 말풍선 답장·생각 스펙트럼·리듬 기록·퍼즐 참여는 수업에서 선생님이 설정한 실시간 서버가 연결돼 있을 때 그 서버로 전송돼요. 연결이 없을 때는 <b>데모 모드</b>로 이 기기에서만 체험돼요.</p>
        <p class="small muted">익명으로 개인정보를 남기지 말고, 힘든 일은 아래 <b>🆘 도움 필요할 때</b>의 전문 상담 기관이나 학교 선생님께 직접 이야기해요.</p>
        <div style="margin-top:8px"><button type="button" class="btn ghost small" id="about-reset">♻️ 학습 기록 초기화</button></div>
        <div id="about-reset-box"></div>
      </div></section>
      <div style="margin-top:14px"><a class="btn ghost small" href="#/">🏠 홈</a></div>
    </div>`;
    $('#about-reset').addEventListener('click', () => {
      const box = $('#about-reset-box');
      box.innerHTML = `<div class="fb err"><b>정말 학습 기록을 지울까요?</b> 되돌릴 수 없어요. <div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="btn danger small" id="about-reset-yes">모두 지우기</button><button type="button" class="btn ghost small" id="about-reset-no">취소</button></div></div>`;
      $('#about-reset-yes').addEventListener('click', () => { resetLearning(); toast('학습 기록을 모두 지웠어요'); render(); });
      $('#about-reset-no').addEventListener('click', () => { box.innerHTML = ''; });
    });
  }

  /* ───────────────────────── 파이어워크 ───────────────────────── */
  function fireworks(count) {
    const n = count || 46;
    const layer = document.createElement('div'); layer.className = 'fw-layer'; layer.setAttribute('aria-hidden', 'true');
    const colors = ['#FFD66B', '#7CE0C3', '#9FD5FF', '#FFBFAB', '#D6C6FF', '#FEE500'];
    for (let i = 0; i < n; i++) {
      const d = document.createElement('span'); d.className = 'fw-dot';
      const ang = Math.random() * Math.PI * 2; const dist = 120 + Math.random() * 240;
      d.style.left = (35 + Math.random() * 30) + 'vw'; d.style.top = (30 + Math.random() * 25) + 'vh';
      d.style.background = colors[i % colors.length];
      d.style.setProperty('--dx', Math.cos(ang) * dist + 'px'); d.style.setProperty('--dy', Math.sin(ang) * dist + 'px');
      d.style.animationDelay = (Math.random() * 0.15) + 's';
      layer.appendChild(d);
    }
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 1700);
  }

  /* ───────────────────────── 🆘 도움 필요할 때 모달 ───────────────────────── */
  function initHelp() {
    const fab = $('#help-fab'); const modal = $('#help-modal');
    if (!fab || !modal) return;
    const open = () => { modal.hidden = false; document.body.classList.add('modal-open'); const c = modal.querySelector('[data-help-close]'); if (c) c.focus(); };
    const close = () => { modal.hidden = true; document.body.classList.remove('modal-open'); fab.focus(); };
    fab.addEventListener('click', open);
    modal.addEventListener('click', (e) => { if (e.target.closest('[data-help-close]')) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) close(); });
  }

  /* ───────────────────────── 시작 ───────────────────────── */
  function init() {
    applySettings();
    const b = $('#btn-big');
    if (b) b.addEventListener('click', () => { const s = settings(); s.big = !s.big; s.teacher = undefined; saveSettings(s); applySettings(); toast(s.big ? '전자칠판 큰 글씨 모드 ON' : '기본 글씨 크기'); });
    window.addEventListener('hashchange', render);
    initHelp();
    if (!location.hash) location.replace('#/');
    render();
    if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
      window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
