/**
 * ─────────────────────────────────────────────────────────────
 * 중1 보건 17차시 — 실시간 협동 활동 서버 (Google Apps Script)
 * ─────────────────────────────────────────────────────────────
 *  · 카톡 말풍선 답장 · 생각 스펙트럼(0~100 + 이유) · 리듬 챌린지 기록 · 4인 단서 퍼즐 참여
 *  · 구글 스프레드시트에 붙인(컨테이너 바인딩) 스크립트로 사용합니다.
 *    (독립 스크립트로 쓴다면 아래 SPREADSHEET_ID 에 시트 ID를 넣으세요)
 *  · 시트 'Responses' 열: A 타임스탬프 | B 방코드 | C 차시 | D 닉네임 | E 메시지
 *                        | F 상태(pending/approved/hidden) | G 종류(kakao/spectrum/rhythm/puzzle) | H 점수
 *
 *  설치 방법은 SETUP_REALTIME.md 를 보세요.
 */

/* ▼▼▼ 반드시 바꿔서 사용하세요! 선생님 비밀번호 (teacher.html 잠금 비밀번호와 같게) ▼▼▼ */
const ADMIN_KEY = 'bogun17-teacher';

const SHEET_NAME = 'Responses';
const SPREADSHEET_ID = '';                       // 컨테이너 바인딩이면 비워 두세요.
const AUTO_APPROVE_KINDS = ['rhythm', 'puzzle']; // 승인 없이 바로 전자칠판에 떠도 되는 기록 종류
const AUTO_APPROVE_ALL = false;                  // true → 금지어 없는 모든 메시지 자동 승인
const MAX_MESSAGE = 300;
const MAX_NICK = 20;

const HEADER = ['타임스탬프', '방코드', '차시', '닉네임', '메시지', '상태', '종류', '점수'];
const BAD_WORDS = ['시발', '씨발', 'ㅅㅂ', '병신', 'ㅂㅅ', '좆', '개새끼', '꺼져', '엿먹어', 'fuck', '섹스'];

/* ───────── 진입점 ───────── */
function doGet(e) {
  try {
    const p = (e && e.parameter) || {};
    const action = String(p.action || 'ping');
    if (action === 'ping') return json_({ ok: true, service: 'mh17', time: new Date().toISOString() });
    if (action === 'board') {
      if (!p.room) return json_({ ok: false, error: 'room-required' });
      return json_({ ok: true, messages: readMessages_(p.room, p.lesson, p.kind, 'approved') });
    }
    if (action === 'inbox') {
      if (String(p.key || '') !== ADMIN_KEY) return json_({ ok: false, error: 'unauthorized' });
      if (!p.room) return json_({ ok: false, error: 'room-required' });
      return json_({ ok: true, messages: readMessages_(p.room, p.lesson, '', '') });
    }
    if (action === 'team') {
      if (!p.room || !p.lesson || !p.team) return json_({ ok: false, error: 'missing-params' });
      return json_({ ok: true, roles: readTeamRoles_(p.room, p.lesson, p.team) });
    }
    return json_({ ok: false, error: 'unknown-action' });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) || '{}';
    const p = JSON.parse(raw);
    const action = String(p.action || 'submit');
    if (action === 'submit') return json_(submit_(p));
    if (action === 'setStatus') {
      if (String(p.key || '') !== ADMIN_KEY) return json_({ ok: false, error: 'unauthorized' });
      return json_(setStatus_(p));
    }
    return json_({ ok: false, error: 'unknown-action' });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

/* ───────── 동작 ───────── */
function submit_(p) {
  const room = String(p.room || '').trim().slice(0, 10);
  const lesson = parseInt(p.lesson, 10);
  const nickname = String(p.nickname || '').trim().slice(0, MAX_NICK);
  const message = String(p.message || '').trim().slice(0, MAX_MESSAGE);
  const kind = ['kakao', 'spectrum', 'rhythm', 'puzzle'].indexOf(p.kind) >= 0 ? p.kind : 'kakao';
  let score = (p.score === null || p.score === undefined || p.score === '') ? '' : Number(p.score);
  if (isNaN(score)) score = '';
  if (!room || !(lesson >= 1 && lesson <= 17)) return { ok: false, error: 'bad-request' };
  if (!nickname || !message) return { ok: false, error: 'empty' };

  const hits = flag_(nickname + ' ' + message);
  let status = 'pending';
  if (!hits.length && (AUTO_APPROVE_ALL || AUTO_APPROVE_KINDS.indexOf(kind) >= 0)) status = 'approved';

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_();
    sh.appendRow([new Date().toISOString(), room, lesson, nickname, message, status, kind, score]);
    const row = sh.getLastRow();
    return { ok: true, id: row, status: status, flagged: hits, flagWords: hits };
  } finally {
    lock.releaseLock();
  }
}

function setStatus_(p) {
  const id = parseInt(p.id, 10);
  const status = String(p.status || '');
  if (!(id >= 2) || ['pending', 'approved', 'hidden'].indexOf(status) < 0) return { ok: false, error: 'bad-request' };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_();
    if (id > sh.getLastRow()) return { ok: false, error: 'not-found' };
    sh.getRange(id, 6).setValue(status); // F열 = 상태
    return { ok: true, id: id, status: status };
  } finally {
    lock.releaseLock();
  }
}

/* ───────── 시트 읽기 ───────── */
function readMessages_(room, lesson, kind, status) {
  if (!room) return [];
  const l = (lesson === undefined || lesson === null || lesson === '') ? null : Number(lesson);
  const k = String(kind || '');
  return rows_(room)
    .filter(function (r) {
      if (l !== null && r.lesson !== l) return false;
      if (k && r.kind !== k) return false;
      if (status && r.status !== status) return false;
      return true;
    })
    .map(withFlags_);
}

function readTeamRoles_(room, lesson, team) {
  const l = Number(lesson);
  const roles = [];
  rows_(room).forEach(function (r) {
    if (r.kind === 'puzzle' && r.lesson === l && r.nickname === String(team) && r.message.indexOf('ROLE:') === 0) {
      const role = r.message.slice(5, 6);
      if (role && roles.indexOf(role) < 0) roles.push(role);
    }
  });
  return roles;
}

function rows_(room) {
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last < 2) return [];
  const values = sh.getRange(2, 1, last - 1, 8).getValues();
  const out = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!v[0] && !v[4]) continue;
    if (room && String(v[1]) !== String(room)) continue;
    out.push({
      id: i + 2,
      ts: (v[0] instanceof Date) ? v[0].toISOString() : String(v[0]),
      room: String(v[1]),
      lesson: Number(v[2]),
      nickname: String(v[3]),
      message: String(v[4]),
      status: String(v[5] || 'pending'),
      kind: String(v[6] || 'kakao'),
      score: (v[7] === '' || v[7] === null) ? null : Number(v[7])
    });
  }
  return out;
}

function withFlags_(r) {
  const hits = flag_(r.nickname + ' ' + r.message);
  r.flagged = hits.length > 0;
  r.flagWords = hits;
  return r;
}

/* ───────── 보조 ───────── */
function flag_(text) {
  const s = String(text || '');
  const low = s.toLowerCase();
  const hits = [];
  BAD_WORDS.forEach(function (w) { if (low.indexOf(w) >= 0) hits.push(w); });
  if (/01[016789][- .]?\d{3,4}[- .]?\d{4}/.test(s)) hits.push('전화번호 패턴');
  if (/(https?:\/\/|www\.)/i.test(s)) hits.push('링크');
  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(s)) hits.push('이메일 패턴');
  return hits;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function ss_() {
  return SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

function sheet_() {
  const spreadsheet = ss_();
  let sh = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = spreadsheet.insertSheet(SHEET_NAME);
    sh.appendRow(HEADER);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADER.length).setFontWeight('bold');
  }
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADER);
    sh.setFrozenRows(1);
  }
  return sh;
}
