/* 중1 보건 17차시 — 교사용 teacher.js (teacher.html 전용)
 * ADMIN_KEY 잠금 → 17차시 수업 가이드(+학생용 QR/집중 잠금) · 승인 대기함 · 전자칠판 보드 · 실시간 설정 · 수업 타이머(Web Audio 차임벨)
 */
(function () {
  'use strict';

  const D = window.MH17;
  const app = document.getElementById('t-app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  /* ───────── 유틸 ───────── */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad2 = (n) => String(n).padStart(2, '0');
  const unitOf = (id) => D.units.find((u) => u.id === id) || D.units[0];
  const lessonOf = (no) => D.lessons.find((l) => l.no === no);
  function fmtStamp(ts) {
    const d = ts instanceof Date ? ts : new Date(ts);
    if (isNaN(d.getTime())) return '';
    return pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function fmtMMSS(sec) { sec = Math.max(0, Math.round(sec)); return pad2(Math.floor(sec / 60)) + ':' + pad2(sec % 60); }
  function toast(msg) {
    const t = $('#toast'); if (!t) return;
    t.textContent = msg; t.classList.add('is-show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('is-show'), 2400);
  }
  const PREFIX = 'mh17:';
  function lsGet(key, def) { try { const raw = localStorage.getItem(PREFIX + key); return raw == null ? def : JSON.parse(raw); } catch (e) { return def; } }
  function lsSet(key, val) { try { localStorage.setItem(PREFIX + key, JSON.stringify(val)); } catch (e) {} }
  function lsDel(key) { try { localStorage.removeItem(PREFIX + key); } catch (e) {} }

  let timers = [];
  function makeInterval(fn, ms) { const id = setInterval(fn, ms); timers.push(id); return id; }
  function clearTimers() { timers.forEach((id) => clearInterval(id)); timers = []; }

  /* ───────── 실시간(RT · 교사용) ───────── */
  const RT_DEFAULTS = { url: '', adminKey: '', room: '1-3', autoApprove: false, baseUrl: '' };
  const RT_BAD = ['시발', '씨발', 'ㅅㅂ', '병신', 'ㅂㅅ', '좆', '개새끼', '꺼져', '엿먹어', 'fuck', '섹스'];
  function rtCfg() { return Object.assign({}, RT_DEFAULTS, lsGet('rt:cfg', {})); }
  function rtSaveCfg(patch) { lsSet('rt:cfg', Object.assign(rtCfg(), patch)); }
  function rtCheck(text) {
    const s = String(text || ''); const low = s.toLowerCase();
    const hits = RT_BAD.filter((w) => low.indexOf(w) >= 0);
    if (/01[016789][- .]?\d{3,4}[- .]?\d{4}/.test(s)) hits.push('전화번호 패턴');
    if (/(https?:\/\/|www\.)/i.test(s)) hits.push('링크');
    if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(s)) hits.push('이메일 패턴');
    return hits;
  }
  function demoMsgs() { const l = lsGet('rt:demo', []); return Array.isArray(l) ? l : []; }
  function normalizeMsg(m) {
    const fw = Array.isArray(m.flagWords) ? m.flagWords : [];
    const checked = rtCheck((m.nickname || '') + ' ' + (m.message || ''));
    const words = fw.length ? fw : checked;
    return Object.assign({}, m, {
      kind: m.kind || 'kakao', status: m.status || 'pending', room: m.room || '',
      lesson: m.lesson == null ? null : Number(m.lesson),
      score: m.score == null || m.score === '' ? null : Number(m.score),
      flagged: !!((m.flagged === true || m.flagged === 'true' || (m.flagWords && m.flagWords.length)) || words.length), flagWords: words
    });
  }
  async function rtPost(payload) {
    const cfg = rtCfg();
    const r = await fetch(cfg.url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ key: cfg.adminKey }, payload)) });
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
  async function rtPing() { const cfg = rtCfg(); if (!cfg.url) return { ok: true, demo: true }; return await rtGet({ action: 'ping' }); }
  async function rtFetchInbox(opts) {
    opts = opts || {}; const cfg = rtCfg();
    if (cfg.url) {
      if (!cfg.adminKey) throw new Error('admin-key-required');
      const j = await rtGet({ action: 'inbox', key: cfg.adminKey, room: cfg.room, lesson: opts.lesson == null ? '' : opts.lesson });
      return (j.messages || []).map(normalizeMsg);
    }
    let list = demoMsgs().filter((m) => m.room === cfg.room);
    if (opts.lesson != null) list = list.filter((m) => Number(m.lesson) === Number(opts.lesson));
    return list.map(normalizeMsg);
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
  async function rtSetStatus(id, status) {
    const cfg = rtCfg();
    if (cfg.url) { await rtPost({ action: 'setStatus', key: cfg.adminKey, id: id, status: status }); return { ok: true }; }
    const list = demoMsgs(); const m = list.find((x) => String(x.id) === String(id));
    if (m) { m.status = status; lsSet('rt:demo', list.slice(-500)); }
    return { ok: true };
  }
  async function rtAutoApprove() {
    const cfg = rtCfg();
    if (!cfg.autoApprove) return;
    try {
      const items = await rtFetchInbox({ lesson: null });
      for (const m of items) { if (m.status === 'pending' && !m.flagged) await rtSetStatus(m.id, 'approved'); }
    } catch (e) {}
  }

  /* ───────── ADMIN_KEY 잠금 ───────── */
  function hashStr(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h >>> 0); }
  function getLock() { return lsGet('t:lock', null); }
  function isUnlocked() { try { return sessionStorage.getItem(PREFIX + 't:unlocked') === '1'; } catch (e) { return false; } }
  function setUnlocked(v) { try { if (v) sessionStorage.setItem(PREFIX + 't:unlocked', '1'); else sessionStorage.removeItem(PREFIX + 't:unlocked'); } catch (e) {} }

  function renderLock(msg) {
    document.body.classList.add('t-locked');
    const has = !!getLock();
    app.innerHTML = `<div class="lock-screen">
      <div class="lock-card">
        <div class="lock-emoji" aria-hidden="true">🔐</div>
        <h1>선생님 대시보드</h1>
        <p class="lock-sub">중1 보건 17차시 · 교사 전용 화면이에요.<br><b>ADMIN_KEY</b>(선생님 비밀번호)를 입력해 주세요.</p>
        <form id="lock-form" autocomplete="off">
          <label class="sr-only" for="lock-key">ADMIN_KEY</label>
          <input type="password" id="lock-key" placeholder="ADMIN_KEY" autocomplete="off" maxlength="64" required>
          <button type="submit" class="btn primary" id="lock-submit">${has ? '🔓 열기' : '🔐 비밀번호 설정하고 열기'}</button>
        </form>
        <p class="fb warn" id="lock-msg" ${msg ? '' : 'hidden'}>${esc(msg || '')}</p>
        <p class="small muted lock-help">${has ? 'Code.gs의 ADMIN_KEY와 같은 값으로 설정하면 실시간 승인까지 바로 돼요.' : '처음 사용한다면 원하는 비밀번호(4자 이상)를 입력해 새로 설정하세요. Code.gs의 ADMIN_KEY와 같은 값으로 맞추면 실시간 승인까지 바로 돼요.'}</p>
        ${has ? '<p class="small muted">비밀번호를 잊었다면 <button type="button" class="link-btn" id="lock-forgot">비밀번호 다시 설정</button></p>' : ''}
        <p class="small muted lock-note">이 잠금은 교실 화면 보호용이에요. 학생에게는 <code>index.html</code>만 배포하고 <code>teacher.html</code>은 알려 주지 마세요.</p>
      </div>
    </div>`;
    const form = $('#lock-form');
    if (form) form.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = $('#lock-key').value.trim();
      if (val.length < 4) { showLockMsg('비밀번호는 4자 이상으로 해 주세요.'); return; }
      const lock = getLock();
      if (!lock) { lsSet('t:lock', hashStr(val)); unlockWith(val); return; }
      if (hashStr(val) !== lock) { showLockMsg('비밀번호가 맞지 않아요. 다시 입력해 주세요.'); $('#lock-key').value = ''; $('#lock-key').focus(); return; }
      unlockWith(val);
    });
    const forgot = $('#lock-forgot');
    if (forgot) forgot.addEventListener('click', () => {
      if (!window.confirm || window.confirm('비밀번호를 지우고 다시 설정할까요?')) { lsDel('t:lock'); renderLock('새 비밀번호를 입력해 설정하세요.'); }
    });
  }
  function showLockMsg(m) { const el = $('#lock-msg'); if (el) { el.hidden = false; el.textContent = m; } }
  function unlockWith(val) {
    setUnlocked(true);
    rtSaveCfg({ adminKey: val });
    document.body.classList.remove('t-locked');
    ui.tab = ui.tab || 'guide';
    renderShell();
    toast('🔓 선생님 대시보드를 열었어요');
  }
  function lockNow() {
    setUnlocked(false);
    rtSaveCfg({ adminKey: '' });
    clearTimers();
    renderLock('잠갔어요. 다시 열려면 ADMIN_KEY를 입력하세요.');
  }

  /* ───────── 학생용 URL / QR ───────── */
  function studentBase() {
    const cfg = rtCfg();
    let b = (cfg.baseUrl || '').trim();
    if (!b) { try { b = new URL('index.html', location.href).href; } catch (e) { b = 'index.html'; } }
    if (/\/$/.test(b)) b += 'index.html';
    else if (!/index\.html(?:[?#].*)?$/i.test(b)) b += '/index.html';
    return b;
  }
  function lessonUrl(n, lock) { return studentBase() + '#lesson=' + n + (lock ? '&lock=1' : ''); }
  function fullUrl() { return studentBase(); }
  function makeQRSVG(text) {
    if (typeof window.qrcode !== 'function') return '<div class="fb err">QR 라이브러리를 불러오지 못했어요.</div>';
    let qr = null;
    for (const t of [0, 4, 6, 8, 10, 12, 15, 20, 25, 30, 40]) {
      try { const q = window.qrcode(t, 'M'); q.addData(text); q.make(); qr = q; break; } catch (e) {}
    }
    if (!qr) return '<div class="fb err">QR을 만들 수 없어요 (URL이 너무 길어요).</div>';
    const n = qr.getModuleCount(); const quiet = 4; let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += 'M' + (c + quiet) + ',' + (r + quiet) + 'h1v1h-1z';
    const size = n + quiet * 2;
    return `<svg class="qr-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR 코드" data-qr-modules="${n}"><rect x="0" y="0" width="${size}" height="${size}" fill="#ffffff"></rect><path d="${d}" fill="#173B38"></path></svg>`;
  }

  /* ───────── 모달 ───────── */
  function openModal(html) {
    const root = $('#t-modal-root');
    root.innerHTML = `<div class="modal-backdrop" id="t-modal" role="dialog" aria-modal="true"><div class="modal-card" role="document">${html}</div></div>`;
    document.body.classList.add('modal-open');
    const m = $('#t-modal');
    m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-modal-close]')) closeModal(); });
    const c = m.querySelector('[data-modal-close]'); if (c) c.focus();
  }
  function closeModal() { const root = $('#t-modal-root'); if (root) root.innerHTML = ''; document.body.classList.remove('modal-open'); }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  function openQrModal(url, title, sub) {
    openModal(`<div class="qr-modal" data-qr-modal data-qr-url="${esc(url)}">
      <div class="modal-head"><h2>📱 ${esc(title)}</h2><button type="button" class="btn ghost small" data-modal-close>✕ 닫기</button></div>
      <p class="small muted">${esc(sub)}</p>
      <div class="qr-box" data-testid="qr-box">${makeQRSVG(url)}</div>
      <div class="qr-url" id="qr-url-text" data-testid="qr-url">${esc(url)}</div>
      <div class="qr-actions">
        <button type="button" class="btn primary" id="qr-copy">📋 URL 복사</button>
        <a class="btn ghost" id="qr-open" href="${esc(url)}" target="_blank" rel="noopener">↗ 새 탭에서 열기</a>
        <button type="button" class="btn ghost" data-modal-close>닫기</button>
      </div>
      <p class="small muted">학생이 휴대폰 카메라로 QR을 찍으면 <b>그 차시만 집중 표시(잠금 모드)</b>로 열려요 — 목차·다른 차시·홈 이동이 숨겨져요.</p>
    </div>`);
    $('#qr-copy').addEventListener('click', async () => {
      try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(url); toast('URL을 복사했어요! 📋'); return; } } catch (e) {}
      const el = $('#qr-url-text');
      if (window.getSelection && document.createRange) { const r = document.createRange(); r.selectNodeContents(el); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
      toast('URL을 선택했어요. 길게 눌러 복사해 주세요.');
    });
  }

  function openGuideModal(no) {
    const L = lessonOf(no); if (!L) return;
    const u = unitOf(L.unit);
    openModal(`<div class="guide-modal" data-guide-modal data-guide-no="${no}">
      <div class="modal-head"><h2>📖 ${no}차시 수업 가이드</h2><button type="button" class="btn ghost small" data-modal-close>✕ 닫기</button></div>
      <h3>${esc(L.title)}</h3>
      <p class="small muted">📖 지구문화사 중학교 보건 — ${esc(L.tbBadge)}</p>
      <p class="small muted">교과서 차례 시작 쪽 ${esc(L.pages)} · 성취기준 ${L.standards.map(esc).join(', ')}</p>
      <div class="fb warn" style="margin-top:8px"><b>🎯 오늘의 목표</b> ${esc(L.goal)}</div>
      <div class="guide-grid">
        <div class="tp-block"><h4>❓ 도입 질문</h4><p>${esc(L.teacher.hook)}</p></div>
        <div class="tp-block"><h4>🪜 수업 진행 팁 3단계</h4>${L.teacher.steps.map((s) => `<div class="tp-step"><span class="lbl">${esc(s.label)}</span><span>${esc(s.text)}</span></div>`).join('')}</div>
        <div class="tp-block"><h4>🖍 판서 · 핵심 키워드</h4><div class="kw">${L.teacher.board.map((k) => `<span>${esc(k)}</span>`).join('')}</div></div>
        <div class="tp-block"><h4>☎ 연계 도움 기관</h4><div class="org-grid">${L.teacher.orgs.map((o) => `<div class="org-card"><b>${esc(o.name)}</b><small>${esc(o.desc || '')}</small></div>`).join('')}</div></div>
        <div class="tp-block"><h4>⚡ 오늘의 활동</h4><p class="small">${esc(L.activity.title)}${(L.extras || []).map((e) => '<br>+ ' + esc(e.title)).join('')}</p></div>
        <div class="tp-block"><h4>🧑‍🎓 학생 화면으로 열기</h4><p class="small"><a href="${esc(lessonUrl(no, true))}" target="_blank" rel="noopener">집중 잠금(#lesson=${no}&amp;lock=1)</a> · <a href="${esc(lessonUrl(no, false))}" target="_blank" rel="noopener">전체 메뉴 포함(#lesson=${no})</a></p></div>
      </div>
      ${no === 17 ? `<div class="tp-block teacher-only" style="display:block;margin-top:8px"><h4>🏁 17차시 빙고 도장 기준</h4><div class="reward-table">${D.meta.bingoRewards.map((r) => `<div class="reward-row"><span>${r.medal}</span><span>빙고 ${r.min}${r.min === r.max ? '' : '~' + r.max}줄</span><b>${esc(r.label)}</b><span class="small muted">(${esc(r.name)})</span></div>`).join('')}</div></div>` : ''}
    </div>`);
  }

  /* ───────── 화면 상태 ───────── */
  let ui = { tab: 'guide', inboxLesson: 'all', boardSub: 'bubbles', boardLesson: 'all', boardSpLesson: 5, boardSig: '' };

  function renderShell() {
    if (!isUnlocked()) { renderLock(); return; }
    document.body.classList.remove('t-locked');
    clearTimers();
    $$('#t-tabs .chip').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === ui.tab));
    const lockBtn = $('#t-lock'); if (lockBtn) lockBtn.onclick = lockNow;
    renderTimerBar();
    if (ui.tab === 'guide') renderGuide();
    else if (ui.tab === 'inbox') renderInbox();
    else if (ui.tab === 'board') renderBoard();
    else renderSettings();
  }
  function switchTab(tab) { ui.tab = tab; closeModal(); window.scrollTo(0, 0); renderShell(); }

  /* ───────── ① 17차시 수업 가이드 (한 화면) ───────── */
  function tRowHTML(l) {
    const u = unitOf(l.unit);
    const badges = (l.badges || []).slice(0, 3).map((b) => `<span class="tb">${esc(b)}</span>`).join('');
    return `<div class="t-row c-${u.color}" data-trow="${l.no}" data-ttitle="${esc(l.title)}">
      <span class="t-no">${pad2(l.no)}</span>
      <div class="t-main">
        <div class="t-title"><span class="t-unit">${u.num}</span> ${esc(l.title)}</div>
        <div class="t-badges">${badges}</div>
      </div>
      <div class="t-actions">
        <button type="button" class="btn ghost tiny" data-guide="${l.no}" title="선생님 수업 가이드">📖</button>
        <button type="button" class="btn primary tiny" data-qr="${l.no}" title="학생용 QR (집중 잠금)">📱 QR</button>
        ${l.no === 17 ? '<button type="button" class="btn sun tiny" data-qr-full="1" title="복습·인터뷰용 전체 17차시 목차 QR">📚 전체 복습 QR</button>' : ''}
      </div>
    </div>`;
  }
  function renderGuide() {
    const left = D.lessons.filter((l) => l.no <= 9).map(tRowHTML).join('');
    const right = D.lessons.filter((l) => l.no >= 10).map(tRowHTML).join('');
    app.innerHTML = `<div class="t-wrap">
      <div class="t-guide-head">
        <div>
          <h1>📋 17차시 수업 구성표 <span class="small muted">확정 압축 커리큘럼 · 2+2+4+1+4+3+1 = 17차시</span></h1>
          <p class="small muted">각 행의 <b>핵심 주제</b>와 <b>주요 활동 배지</b>를 한눈에 보고, <b>📱 QR</b>을 누르면 그 차시로 바로 열리는 학생용 QR이 떠요. 기본 링크는 <code>index.html#lesson=N&amp;lock=1</code> <b>집중 잠금</b>이에요.</p>
        </div>
        <div class="t-guide-actions">
          <button type="button" class="btn ghost small" id="t-print-guide">🖨 인쇄</button>
          <span class="pill" id="t-conn-chip">${rtCfg().url ? '🟢 실시간 서버' : '🧪 데모 모드'}${rtCfg().url && !rtCfg().adminKey ? ' · 키 필요' : ''}</span>
        </div>
      </div>
      <div class="t-grid" id="t-grid">
        <div class="t-col">${left}</div>
        <div class="t-col">${right}</div>
      </div>
      <p class="small muted t-note">📚 <b>전체 17차시 복습·인터뷰용 전체 목차 QR</b>은 <b>17차시 행</b>에 있어요(잠금 없음 · <code>index.html</code>). 쪽수는 지구문화사 「보건」 공개 전시본 차례에 표기된 소단원 시작 쪽수예요.</p>
    </div>`;
    $('#t-print-guide').addEventListener('click', () => window.print());
    $('#t-grid').addEventListener('click', (e) => {
      const g = e.target.closest('[data-guide]'); const q = e.target.closest('[data-qr]'); const qf = e.target.closest('[data-qr-full]');
      if (g) { openGuideModal(+g.dataset.guide); return; }
      if (q) { const no = +q.dataset.qr; const L = lessonOf(no); openQrModal(lessonUrl(no, true), no + '차시 · ' + L.title, '학생용 · 집중 잠금 (#lesson=' + no + '&lock=1)'); return; }
      if (qf) { openQrModal(fullUrl(), '전체 17차시 목차 (복습·인터뷰용)', '전체 목차 · 잠금 없음 (index.html)'); return; }
    });
  }

  /* ───────── ② 승인 대기함 ───────── */
  let inboxItems = [];
  function kindLabel(k) { return { kakao: '💬 카톡', spectrum: '🎚️ 스펙트럼', rhythm: '🥁 리듬', puzzle: '🧩 퍼즐' }[k] || '💬 카톡'; }
  function msgCardHTML(m) {
    let actions = '';
    if (m.status === 'pending') actions = `<button type="button" class="btn primary tiny" data-act-approve="${esc(m.id)}">✅ 승인 (전자칠판에 띄우기)</button><button type="button" class="btn ghost tiny" data-act-hide="${esc(m.id)}">🚫 숨김</button>`;
    else if (m.status === 'approved') actions = `<button type="button" class="btn ghost tiny" data-act-hide="${esc(m.id)}">🚫 숨김</button>`;
    else actions = `<button type="button" class="btn soft tiny" data-act-approve="${esc(m.id)}">✅ 다시 승인</button>`;
    return `<div class="msg-card ${m.status === 'pending' ? 'is-pending' : ''} ${m.status === 'hidden' ? 'is-hidden' : ''}" data-msg-id="${esc(m.id)}" data-status="${esc(m.status)}" data-kind="${esc(m.kind)}">
      <div class="msg-head"><span class="msg-kind k-${esc(m.kind)}">${kindLabel(m.kind)}</span><b class="msg-nick">${esc(m.nickname)}</b><span class="pill">${m.lesson == null ? '-' : m.lesson + '차시'}</span><span class="pill">방 ${esc(m.room)}</span><span class="small muted">${esc(fmtStamp(m.ts))}</span></div>
      ${m.kind === 'spectrum' ? `<div><span class="sp-score">${esc(m.score)}점</span> <span class="small muted">스펙트럼 위치</span></div>` : ''}
      <div class="msg-text ${m.kind === 'kakao' ? 'kakao' : ''}">${esc(m.message)}</div>
      ${m.flagged ? `<div class="msg-flag">⚠️ 금지어/개인정보 자동 감지: ${esc((m.flagWords || []).join(', ') || '주의 표현')}</div>` : (m.status === 'pending' ? '<div class="msg-ok">✅ 금지어 없음</div>' : '')}
      <div class="msg-actions">${actions}</div>
    </div>`;
  }
  function renderInbox() {
    const cfg = rtCfg();
    const lessonOpts = ['all', 5, 6, 12, 13, 15];
    app.innerHTML = `<div class="t-wrap">
      <div class="tool-head">
        <h1>💬 카톡 말풍선 · 생각 스펙트럼 승인 대기함</h1>
        <p>학생이 보낸 말풍선·이유·기록은 먼저 <b>대기</b>로 들어와요. <b>✅ 승인</b>하면 전자칠판 공유 보드에 뜨고, <b>🚫 숨김</b>은 보드에서 빼요.</p>
        <div class="toolbar">
          <span class="status-chip ${cfg.url ? 'live' : 'demo'}" id="rt-mode-chip">${cfg.url ? '🟢 실시간 서버 연결됨' : '🧪 데모 모드 (이 브라우저 저장소)'}</span>
          <label>방 코드 <input type="text" id="inbox-room" value="${esc(cfg.room)}" maxlength="10" aria-label="방 코드"></label>
          <label>차시 <select id="inbox-lesson" aria-label="차시 필터">${lessonOpts.map((n) => `<option value="${n}" ${String(ui.inboxLesson) === String(n) ? 'selected' : ''}>${n === 'all' ? '전체 차시' : n + '차시'}</option>`).join('')}</select></label>
          <button type="button" class="btn ghost small" id="inbox-refresh">🔄 새로고침</button>
          <button type="button" class="btn soft small" id="inbox-goboard">🖥️ 전자칠판 보드 열기</button>
          <label class="toggle-line"><input type="checkbox" id="inbox-auto" ${cfg.autoApprove ? 'checked' : ''}> 전체 자동 승인 (착한 반 모드)</label>
        </div>
      </div>
      <div id="inbox-summary" class="plan-summary" style="margin-top:12px"></div>
      <div id="inbox-msg" class="msg-list"></div>
    </div>`;
    $('#inbox-goboard').addEventListener('click', () => switchTab('board'));
    $('#inbox-room').addEventListener('change', (e) => { rtSaveCfg({ room: e.target.value.trim() || '1-3' }); toast('방 코드를 바꿨어요'); refreshInbox(); });
    $('#inbox-lesson').addEventListener('change', (e) => { ui.inboxLesson = e.target.value; refreshInbox(); });
    $('#inbox-refresh').addEventListener('click', async () => { await rtAutoApprove(); await refreshInbox(); toast('새로고침!'); });
    $('#inbox-auto').addEventListener('change', async (e) => { rtSaveCfg({ autoApprove: e.target.checked }); if (e.target.checked) await rtAutoApprove(); await refreshInbox(); toast(e.target.checked ? '전체 자동 승인 켜짐 — 새 말풍선을 바로 승인해요' : '전체 자동 승인 꺼짐'); });
    $('#inbox-msg').addEventListener('click', async (e) => {
      const ap = e.target.closest('[data-act-approve]'); const hd = e.target.closest('[data-act-hide]');
      if (ap) { try { await rtSetStatus(ap.dataset.actApprove, 'approved'); toast('✅ 승인! 전자칠판 보드에 떠요'); await refreshInbox(); } catch (er) { toast('승인 실패: ' + (er.message || '')); } }
      if (hd) { try { await rtSetStatus(hd.dataset.actHide, 'hidden'); toast('🚫 숨김 처리했어요'); await refreshInbox(); } catch (er) { toast('숨김 실패: ' + (er.message || '')); } }
    });
    refreshInbox();
    makeInterval(async () => { await rtAutoApprove(); await refreshInbox(true); }, 4000);
  }
  function renderInboxLists() {
    const box = $('#inbox-msg'); const sum = $('#inbox-summary'); if (!box) return;
    const pending = inboxItems.filter((m) => m.status === 'pending').sort((a, b) => new Date(a.ts) - new Date(b.ts));
    const approved = inboxItems.filter((m) => m.status === 'approved').sort((a, b) => new Date(b.ts) - new Date(a.ts));
    const hidden = inboxItems.filter((m) => m.status === 'hidden').sort((a, b) => new Date(b.ts) - new Date(a.ts));
    const cfg = rtCfg();
    if (sum) sum.innerHTML = `<span class="pill">⏳ 대기 <b>${pending.length}</b></span><span class="pill">✅ 승인 ${approved.length}</span><span class="pill">🚫 숨김 ${hidden.length}</span><span class="pill">방 ${esc(cfg.room)}</span>` + (cfg.autoApprove ? '<span class="pill" style="background:var(--ok-soft)">자동 승인 켜짐</span>' : '');
    box.innerHTML = `<h3 class="section-title" style="margin-top:14px">⏳ 승인 대기 (${pending.length})</h3>` +
      (pending.length ? pending.map(msgCardHTML).join('') : '<div class="msg-empty">대기 중인 말풍선이 없어요. 학생이 시나리오 차시의 카톡방이나 스펙트럼 투표를 보내면 여기에 들어와요.</div>') +
      `<h3 class="section-title" style="margin-top:18px">✅ 승인됨 (${approved.length})</h3>` +
      (approved.length ? approved.map(msgCardHTML).join('') : '<div class="msg-empty">아직 승인된 말풍선이 없어요.</div>') +
      `<h3 class="section-title" style="margin-top:18px">🚫 숨김 (${hidden.length})</h3>` +
      (hidden.length ? hidden.map(msgCardHTML).join('') : '<div class="msg-empty">숨김 처리한 말풍선이 없어요.</div>');
  }
  async function refreshInbox(quiet) {
    const box = $('#inbox-msg'); const sum = $('#inbox-summary');
    const lesson = ui.inboxLesson === 'all' ? null : +ui.inboxLesson;
    try { inboxItems = await rtFetchInbox({ lesson: lesson }); renderInboxLists(); }
    catch (e) {
      const m = e.message || '';
      if (sum) sum.innerHTML = `<div class="fb err">불러오지 못했어요: ${esc(m)}${m === 'unauthorized' || m === 'admin-key-required' ? ' — 잠금 비밀번호와 Code.gs의 ADMIN_KEY가 같은지 확인해 주세요. ⚙️ 실시간 서버 설정에서도 확인할 수 있어요.' : ''}</div>`;
      if (box) box.innerHTML = '';
    }
  }

  /* ───────── ③ 전자칠판 공유 보드 ───────── */
  function renderBoard() {
    const cfg = rtCfg();
    app.innerHTML = `<div class="t-wrap t-wrap-wide board-fs" id="board-fs">
      <div class="tool-head">
        <h1>🖥️ 전자칠판 공유 보드</h1>
        <p>선생님이 <b>승인한</b> 말풍선·의견만 보여요. 4초마다 자동으로 새로고침돼요. <span class="status-chip ${cfg.url ? 'live' : 'demo'}" id="board-mode">${cfg.url ? '🟢 실시간 서버' : '🧪 데모 모드'}</span></p>
        <div class="board-tabs" role="tablist">
          <button type="button" class="chip ${ui.boardSub === 'bubbles' ? 'is-active' : ''}" data-btab="bubbles">💬 카톡 말풍선</button>
          <button type="button" class="chip ${ui.boardSub === 'spectrum' ? 'is-active' : ''}" data-btab="spectrum">🎚️ 생각 스펙트럼</button>
          <button type="button" class="chip ${ui.boardSub === 'rhythm' ? 'is-active' : ''}" data-btab="rhythm">🏆 리듬 순위</button>
        </div>
        <div class="toolbar" id="board-controls"></div>
      </div>
      <div class="board-panel" id="board-panel"><div class="msg-empty">불러오는 중…</div></div>
      <div class="board-foot"><button type="button" class="btn primary small" id="board-full-btn">⛶ 전체 화면</button><button type="button" class="btn ghost small" id="board-goback">← 승인 대기함</button></div>
    </div>`;
    $$('.board-tabs .chip', app).forEach((b) => b.addEventListener('click', () => {
      ui.boardSub = b.dataset.btab; ui.boardSig = '';
      $$('.board-tabs .chip', app).forEach((x) => x.classList.toggle('is-active', x === b));
      renderBoardControls(); refreshBoard();
    }));
    $('#board-goback').addEventListener('click', () => switchTab('inbox'));
    const fsBtn = $('#board-full-btn');
    fsBtn.addEventListener('click', () => {
      try {
        if (document.fullscreenElement) document.exitFullscreen();
        else if ($('#board-fs').requestFullscreen) $('#board-fs').requestFullscreen();
      } catch (e) {}
    });
    renderBoardControls();
    ui.boardSig = '';
    refreshBoard();
    makeInterval(async () => { await rtAutoApprove(); refreshBoard(); }, 4000);
  }
  function renderBoardControls() {
    const box = $('#board-controls'); if (!box) return;
    if (ui.boardSub === 'bubbles') {
      box.innerHTML = `<label>차시 <select id="board-lesson" aria-label="차시 필터"><option value="all">전체 (5·6·12·13차시)</option>${[5, 6, 12, 13].map((n) => `<option value="${n}" ${String(ui.boardLesson) === String(n) ? 'selected' : ''}>${n}차시</option>`).join('')}</select></label><span class="small muted">승인된 학생 말풍선이 최신순으로 보여요</span>`;
      $('#board-lesson').addEventListener('change', (e) => { ui.boardLesson = e.target.value; ui.boardSig = ''; refreshBoard(); });
    } else if (ui.boardSub === 'spectrum') {
      box.innerHTML = `<label>차시 <select id="board-sp-lesson" aria-label="스펙트럼 차시">${[[5, '흡연과 또래 압박'], [6, '음주와 또래 압박'], [12, '스킨십과 동의'], [13, '온라인 그루밍']].map(([n, t]) => `<option value="${n}" ${+ui.boardSpLesson === n ? 'selected' : ''}>${n}차시 · ${esc(t)}</option>`).join('')}</select></label><span class="small muted">점 하나 = 학생 한 명의 생각 위치(0~100)</span>`;
      $('#board-sp-lesson').addEventListener('change', (e) => { ui.boardSpLesson = +e.target.value; ui.boardSig = ''; refreshBoard(); });
    } else {
      box.innerHTML = '<span class="small muted">15차시 심폐소생술 · 30회 리듬 챌린지 정확도 순위 (승인된 기록)</span>';
    }
  }
  async function refreshBoard() {
    if (!isUnlocked() || ui.tab !== 'board') return;
    const panel = $('#board-panel'); if (!panel) return;
    try {
      if (ui.boardSub === 'bubbles') {
        const list = (await rtFetchBoard({ lesson: ui.boardLesson === 'all' ? null : +ui.boardLesson, kind: 'kakao' }))
          .filter((m) => [5, 6, 12, 13].indexOf(m.lesson) >= 0).sort((a, b) => new Date(b.ts) - new Date(a.ts));
        const sig = 'b:' + ui.boardLesson + ':' + list.map((m) => m.id).join(',');
        if (sig === ui.boardSig) return; ui.boardSig = sig;
        if (!list.length) { panel.innerHTML = '<div class="msg-empty">아직 승인된 말풍선이 없어요.<br>학생이 보낸 답장을 <b>승인 대기함</b>에서 ✅ 승인하면 여기에 나타나요.</div>'; return; }
        panel.innerHTML = `<div class="board-bubbles" data-testid="board-bubbles">${list.map((m) => `<div class="board-bubble" data-board-bubble><span class="bb-name">${esc(m.nickname)} · ${m.lesson}차시 · 방 ${esc(m.room)}</span>${esc(m.message)}<span class="bb-meta">${esc(fmtStamp(m.ts))}</span></div>`).join('')}</div>`;
      } else if (ui.boardSub === 'spectrum') {
        const lno = +ui.boardSpLesson; const L = lessonOf(lno);
        const sp = L && (L.extras || []).find((e) => e.type === 'spectrum');
        const list = (await rtFetchBoard({ lesson: lno, kind: 'spectrum' })).sort((a, b) => new Date(a.ts) - new Date(b.ts));
        const sig = 's:' + lno + ':' + list.map((m) => m.id).join(',');
        if (sig === ui.boardSig) return; ui.boardSig = sig;
        const avg = list.length ? Math.round(list.reduce((a, m) => a + (Number(m.score) || 0), 0) / list.length) : null;
        panel.innerHTML = `<div data-testid="spectrum-board" data-lesson="${lno}">
          <div class="sp-statement">Q. ${esc(sp ? sp.statement : '')}</div>
          <div class="sp-lines"><span>참여 ${list.length}명</span><span>평균 ${avg == null ? '-' : avg}점</span><span>0 · ${esc(sp ? sp.lowLabel : '')} ↔ 100 · ${esc(sp ? sp.highLabel : '')}</span></div>
          ${list.length ? dotPlotHTML(list) : '<div class="msg-empty">아직 승인된 스펙트럼 의견이 없어요. 승인 대기함에서 ✅ 승인하면 점이 찍혀요.</div>'}
          <h3 class="section-title" style="margin-top:16px">💬 학생들의 한 줄 이유 <span class="count">${list.length}개</span></h3>
          ${list.length ? `<div class="sp-reasons">${list.slice().reverse().map((m) => `<div class="sp-reason" data-testid="sp-reason"><div class="sr-top"><span class="sp-score">${esc(m.score)}점</span><b>${esc(m.nickname)}</b><span class="small muted">${esc(fmtStamp(m.ts))}</span></div>${esc(m.message)}</div>`).join('')}</div>` : '<div class="msg-empty">승인된 이유가 아직 없어요.</div>'}
        </div>`;
      } else {
        const list = (await rtFetchBoard({ lesson: 15, kind: 'rhythm' })).slice().sort((a, b) => (b.score || 0) - (a.score || 0) || new Date(a.ts) - new Date(b.ts));
        const sig = 'r:' + list.map((m) => m.id).join(',');
        if (sig === ui.boardSig) return; ui.boardSig = sig;
        const medals = ['🥇', '🥈', '🥉'];
        panel.innerHTML = `<div data-testid="rhythm-board">${list.length ? `<div class="leaderboard">${list.map((m, i) => `<div class="lb-row" data-board-lb><span class="lb-rank">${medals[i] || (i + 1)}</span><b>${esc(m.nickname)}</b><span class="pill">${m.score == null ? '' : esc(m.score) + '%'}</span><span class="small muted">${esc(m.message)}</span><span class="small muted" style="margin-left:auto">${esc(fmtStamp(m.ts))}</span></div>`).join('')}</div>` : '<div class="msg-empty">아직 승인된 리듬 기록이 없어요. 15차시 30회 리듬 챌린지에 도전해 보세요!</div>'}</div>`;
      }
    } catch (e) { panel.innerHTML = `<div class="msg-empty">불러오지 못했어요: ${esc(e.message || '')}</div>`; }
  }
  function dotPlotHTML(votes) {
    const bins = Array.from({ length: 20 }, () => []);
    votes.forEach((v) => { const s = Math.max(0, Math.min(100, Number(v.score) || 0)); bins[Math.min(19, Math.floor(s / 5))].push(v); });
    return `<div class="spectrum-plot" data-testid="spectrum-plot" data-dots="${votes.length}">
      <div class="sp-cols">${bins.map((b, i) => `<div class="sp-col" title="${i * 5}~${i * 5 + 4}점"><div>${b.map((v) => `<span class="sp-dot" title="${esc(v.nickname)} · ${Number(v.score)}점"></span>`).join('')}</div></div>`).join('')}</div>
      <div class="sp-axis"><span>0점</span><span>50점</span><span>100점</span></div>
    </div>`;
  }

  /* ───────── ④ 실시간 서버 설정 ───────── */
  function renderSettings() {
    const cfg = rtCfg();
    const configLine = `window.MH17_CONFIG = { url: '${cfg.url || ''}', room: '${cfg.room || '1-3'}' };`;
    app.innerHTML = `<div class="t-wrap">
      <div class="tool-head">
        <h1>⚙️ 실시간 서버 설정 (Google Apps Script)</h1>
        <p>URL을 연결하면 학생 답장·스펙트럼·퍼즐·리듬 기록이 실제로 모여요. 비워 두면 <b>데모 모드</b>(같은 브라우저 저장소)로 동작해요. 배포 순서는 <code>SETUP_REALTIME.md</code>, 서버 코드는 <code>google-apps-script/Code.gs</code>예요.</p>
      </div>
      <div class="act" style="margin-top:14px">
        <div class="rt-form">
          <label>Apps Script 웹 앱 URL (…/exec)<input type="text" id="rt-url" value="${esc(cfg.url)}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off" spellcheck="false"></label>
          <div class="rt-row">
            <label>선생님 비밀번호 (ADMIN_KEY) — 잠금 비밀번호와 같게<input type="text" id="rt-key" value="${esc(cfg.adminKey)}" placeholder="Code.gs의 ADMIN_KEY" autocomplete="off" spellcheck="false"></label>
            <label>방 코드<input type="text" id="rt-room" value="${esc(cfg.room)}" maxlength="10"></label>
          </div>
          <label>학생용 기본 주소 (QR에 들어갈 주소 · 비워 두면 이 파일 옆의 index.html)<input type="text" id="rt-base" value="${esc(cfg.baseUrl)}" placeholder="예: https://내사이트.github.io/bogun17/index.html" autocomplete="off" spellcheck="false"></label>
          <div class="rt-row">
            <button type="button" class="btn primary small" id="rt-save">💾 저장</button>
            <button type="button" class="btn ghost small" id="rt-test">🔌 연결 테스트</button>
            <button type="button" class="btn ghost small" id="rt-clear-demo">🧹 데모 메시지 지우기</button>
          </div>
          <div class="small" id="rt-test-out"></div>
        </div>
        <div class="fb warn" style="margin-top:12px">
          <b>학생용 index.html이 서버 URL을 알아야 학생 기기에서 전송돼요.</b> 배포할 때 <code>config.js</code> 파일에 아래 한 줄을 넣어 주세요(URL을 바꾸면 자동으로 바뀝니다):
          <pre class="cfg-line" id="config-line">${esc(configLine)}</pre>
          <button type="button" class="btn soft small" id="cfg-copy">📋 복사</button>
        </div>
        <p class="small muted" style="margin-top:10px">현재 상태: <b>${cfg.url ? '🟢 URL 설정됨' : '🧪 데모 모드'}</b> · 방 코드 <b>${esc(cfg.room)}</b> · 자동 승인 <b>${cfg.autoApprove ? 'ON' : 'OFF'}</b></p>
        <p class="small muted">※ 잠금 비밀번호는 교실 화면 보호용이에요. 진짜 보호는 Code.gs의 <code>ADMIN_KEY</code>가 해요. 학생 개인정보·민감 정보는 받지 않도록 지도해 주세요.</p>
      </div>
    </div>`;
    const urlEl = $('#rt-url');
    urlEl.addEventListener('input', () => { $('#config-line').textContent = "window.MH17_CONFIG = { url: '" + urlEl.value.trim() + "', room: '" + ($('#rt-room').value.trim() || '1-3') + "' };"; });
    $('#rt-room').addEventListener('input', () => { $('#config-line').textContent = "window.MH17_CONFIG = { url: '" + urlEl.value.trim() + "', room: '" + ($('#rt-room').value.trim() || '1-3') + "' };"; });
    $('#rt-save').addEventListener('click', () => {
      const url = urlEl.value.trim();
      if (url && !/^https:\/\/.+/i.test(url)) { toast('URL은 https://로 시작해야 해요'); return; }
      rtSaveCfg({ url: url, adminKey: $('#rt-key').value.trim(), room: ($('#rt-room').value.trim() || '1-3'), baseUrl: $('#rt-base').value.trim() });
      toast('설정을 저장했어요');
      renderShell();
    });
    $('#rt-test').addEventListener('click', async () => {
      const out = $('#rt-test-out'); out.textContent = '연결 확인 중…';
      try { const j = await rtPing(); out.textContent = j.demo ? '🧪 데모 모드로 동작 중이에요 (서버 없이 이 브라우저에서 체험).' : '✅ 연결 성공! 서버가 응답했어요.'; }
      catch (e) { out.textContent = '❌ 연결 실패: ' + (e.message || 'error') + ' — URL과 배포 권한(모든 사용자)을 확인하세요.'; }
    });
    $('#rt-clear-demo').addEventListener('click', () => {
      lsDel('rt:demo');
      try { Object.keys(localStorage).forEach((k) => { if (k.indexOf(PREFIX + 'pz:') === 0) localStorage.removeItem(k); }); } catch (e) {}
      toast('데모 메시지를 지웠어요');
    });
    $('#cfg-copy').addEventListener('click', async () => {
      const txt = $('#config-line').textContent;
      try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(txt); toast('config.js 한 줄을 복사했어요! 📋'); return; } } catch (e) {}
      toast('길게 눌러 복사해 주세요.');
    });
  }

  /* ───────── ⏱️ 수업 타이머 + Web Audio 차임벨 ───────── */
  const timer = { total: 120, remain: 120, running: false, endAt: null, msg: '' };
  let chimeOn = lsGet('t:chime', true);
  let audioCtx = null;
  function getAudioCtx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { if (!audioCtx) audioCtx = new AC(); if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {}); return audioCtx; } catch (e) { return null; }
  }
  function playChime() {
    const ctx = getAudioCtx();
    if (!ctx) { toast('이 브라우저에서는 소리를 낼 수 없어요'); return false; }
    const t0 = ctx.currentTime + 0.06;
    const notes = [783.99, 659.25, 523.25]; // 딩(높음) - 동 - 댕(낮음)
    notes.forEach((freq, i) => {
      const start = t0 + i * 0.52;
      [['sine', freq, 0.30, 1.7], ['triangle', freq * 2, 0.06, 1.0], ['sine', freq * 0.5, 0.09, 1.9]].forEach(([type, f, g, dur]) => {
        const osc = ctx.createOscillator(); const gain = ctx.createGain();
        osc.type = type; osc.frequency.value = f;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(g, start + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(start); osc.stop(start + dur + 0.05);
      });
    });
    return true;
  }
  function renderTimerBar() {
    const bar = $('#t-timer-bar'); if (!bar) return;
    bar.innerHTML = `<div class="timer-widget" id="timer-widget" data-testid="timer-widget">
      <span class="tw-title">⏱️ 수업 타이머</span>
      <div class="tw-presets">${[1, 2, 3, 5, 10].map((m) => `<button type="button" class="tw-preset ${timer.total === m * 60 ? 'is-active' : ''}" data-tmin="${m}">${m}분</button>`).join('')}
        <input type="number" id="tw-custom" min="1" max="180" placeholder="직접(분)" aria-label="직접 입력 (분)">
        <button type="button" class="btn ghost tiny" id="tw-set">설정</button>
      </div>
      <div class="tw-display" id="tw-display" data-testid="timer-display">${fmtMMSS(timer.remain)}</div>
      <button type="button" class="btn primary small" id="tw-toggle">${timer.running ? '⏸ 일시정지' : '▶ 시작'}</button>
      <button type="button" class="btn ghost small" id="tw-reset">↺ 초기화</button>
      <button type="button" class="toggle-btn ${chimeOn ? '' : 'off'}" id="tw-chime" aria-pressed="${chimeOn}">${chimeOn ? '🔔 알림음 ON' : '🔕 알림음 OFF'}</button>
      <button type="button" class="btn ghost small" id="tw-test">🔊 소리 테스트</button>
      <span class="tw-msg" id="tw-msg" data-testid="timer-msg">${esc(timer.msg)}</span>
    </div>`;
    bar.onclick = onTimerClick;
    updateTimerUI();
  }
  function onTimerClick(e) {
    const pre = e.target.closest('[data-tmin]');
    if (pre) { setTimer(+pre.dataset.tmin * 60); getAudioCtx(); return; }
    if (e.target.closest('#tw-set')) {
      const v = parseFloat(($('#tw-custom') || {}).value);
      if (!v || v < 0.1 || v > 180) { toast('1~180분 사이로 입력해 주세요'); return; }
      setTimer(Math.round(v * 60)); getAudioCtx(); return;
    }
    if (e.target.closest('#tw-toggle')) { toggleTimer(); return; }
    if (e.target.closest('#tw-reset')) { setTimer(timer.total); return; }
    if (e.target.closest('#tw-chime')) { chimeOn = !chimeOn; lsSet('t:chime', chimeOn); if (chimeOn) { getAudioCtx(); playChime(); } updateTimerUI(); return; }
    if (e.target.closest('#tw-test')) { if (playChime()) toast('🔔 딩-동-댕! 차임벨 테스트'); return; }
  }
  function setTimer(sec) { timer.total = sec; timer.remain = sec; timer.running = false; timer.endAt = null; timer.msg = ''; updateTimerUI(); }
  function toggleTimer() {
    getAudioCtx();
    if (timer.running) { timer.remain = Math.max(0, Math.round((timer.endAt - Date.now()) / 1000)); timer.running = false; timer.endAt = null; }
    else {
      if (timer.remain <= 0) timer.remain = timer.total;
      timer.running = true; timer.endAt = Date.now() + timer.remain * 1000; timer.msg = '';
    }
    updateTimerUI();
  }
  function updateTimerUI() {
    const disp = $('#tw-display'); const toggle = $('#tw-toggle'); const msg = $('#tw-msg');
    if (disp) { disp.textContent = fmtMMSS(timer.running ? Math.max(0, (timer.endAt - Date.now()) / 1000) : timer.remain); disp.classList.toggle('is-running', timer.running); disp.classList.toggle('is-done', timer.msg.indexOf('종료') >= 0); }
    if (toggle) toggle.textContent = timer.running ? '⏸ 일시정지' : '▶ 시작';
    if (msg) msg.textContent = timer.msg;
    $$('.tw-preset').forEach((b) => b.classList.toggle('is-active', +b.dataset.tmin * 60 === timer.total));
    const ch = $('#tw-chime'); if (ch) { ch.setAttribute('aria-pressed', String(chimeOn)); ch.textContent = chimeOn ? '🔔 알림음 ON' : '🔕 알림음 OFF'; ch.classList.toggle('off', !chimeOn); }
    document.title = timer.running ? ('⏱ ' + fmtMMSS(Math.max(0, (timer.endAt - Date.now()) / 1000)) + ' · 선생님 대시보드') : '선생님 대시보드 · 중1 보건 17차시';
  }
  // 타이머 전용 인터벌 (탭 이동과 무관하게 유지)
  setInterval(() => {
    if (!timer.running) return;
    const left = (timer.endAt - Date.now()) / 1000;
    if (left <= 0) {
      timer.running = false; timer.remain = 0; timer.endAt = null; timer.msg = '⏰ 시간 종료! 다음 활동으로 넘어가요';
      updateTimerUI();
      if (chimeOn) { const ok = playChime(); if (!ok) toast('⏰ 시간 종료!'); }
      toast('⏰ 수업 타이머 종료!');
      return;
    }
    const disp = $('#tw-display'); if (disp) disp.textContent = fmtMMSS(left);
    document.title = '⏱ ' + fmtMMSS(left) + ' · 선생님 대시보드';
  }, 200);

  /* ───────── 시작 ───────── */
  function init() {
    $$('#t-tabs .chip').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
    document.addEventListener('fullscreenchange', () => { const b = $('#board-full-btn'); if (b) b.textContent = document.fullscreenElement ? '⛶ 전체 화면 끄기' : '⛶ 전체 화면'; });
    if (!isUnlocked()) { renderLock(); return; }
    renderShell();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
