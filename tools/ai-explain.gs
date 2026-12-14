/**
 * 차오름 자습실 "왜 틀렸어요?" AI 설명용 앱스 스크립트 (기존 스크립트와 별개)
 *
 * 학생이 시험을 제출한 뒤 틀린 문항에서 버튼을 누르면, 이 스크립트가
 * 사이트에 올라가 있는 문제 파일(qz/<시험>.json)을 직접 읽어 지문·문제·정답·공식 해설을 꺼내고
 * Claude API에 물어 학생 답에 맞춘 설명을 돌려줍니다.
 * 학생 화면은 시험 이름, 문항 번호, 학생이 고른 답만 보냅니다. 그래서 이 주소를 다른 용도로 쓸 수 없습니다.
 *
 * 설치 방법
 * 1. script.google.com 에서 [새 프로젝트]를 만들고 이 코드를 통째로 붙여 넣습니다.
 * 2. 왼쪽 톱니바퀴 [프로젝트 설정] → 맨 아래 [스크립트 속성 추가]
 *    속성: ANTHROPIC_API_KEY / 값: console.anthropic.com 에서 만든 API 키 (sk-ant-로 시작)
 *    API 키는 이 스크립트 속성에만 두고, 코드나 사이트에는 절대 넣지 않습니다.
 * 3. [배포 > 새 배포 > 유형: 웹 앱] → 실행: 나 / 액세스 권한: 모든 사용자 → 배포.
 *    처음 한 번 권한 승인 창이 뜨면 허용합니다.
 * 4. 나온 /exec 주소를 index.html 의 AI_URL 에 넣습니다.
 *
 * 크레딧 보호
 * - 학생 한 명당 하루 PER_STUDENT_DAY 번, 학원 전체 하루 PER_DAY 번까지만 새로 물어봅니다.
 * - 같은 문항·같은 오답은 6시간 동안 저장해 둔 설명을 다시 보여 줘서 크레딧이 들지 않습니다.
 * - 잠깐 끄려면 스크립트 속성에 AI_OFF = 1 을 넣습니다 (지우면 다시 켜짐).
 * 기록 시트의 'AI 설명' 탭에 누가 어떤 설명을 받았는지 남깁니다.
 *
 * 질문하기 AI 답 (type: 'ask')
 * - 학생이 '질문하기'로 보낸 질문에 AI가 바로 답합니다. 문항에서 물었으면 그 문항의 지문·문제·정답·해설을 같이 봅니다.
 * - 질문 자체는 사이트가 지금처럼 기존 질문 스크립트로도 보내서 '질문' 탭에 남고, 이 스크립트는 그 행의
 *   'AI 답' 칸(F열)에 답을 채웁니다. 행을 못 찾으면 'AI 답변' 탭에 따로 남깁니다.
 * - 하루 횟수 제한은 AI 설명과 함께 셉니다.
 */
const SITE = 'https://choesng-bit.github.io/chaoreum-haeseol/';
const SHEET_ID = '1W2XQ4aGKrYmF4gnJKRVgXAnjiNpMjWYuma4F6DtORh4'; // 자습실 질문·풀이 기록
const MODEL = 'claude-opus-5-5';
const PER_STUDENT_DAY = 20;
const PER_DAY = 400;
const CIRC = ['①', '②', '③', '④', '⑤', '⑥'];

const SYSTEM = [
  '너는 차오름학원 국어 선생님을 돕는 조교야. 중학생이 자습실 사이트에서 시험 문제를 풀고 틀린 문항에 대해 "왜 틀렸어요?"를 눌렀어.',
  '아래에 지문, 문제, 선택지, 공식 정답, 선생님이 쓴 공식 해설, 학생이 고른 답이 주어져.',
  '',
  '규칙',
  '- 공식 정답과 공식 해설이 맞다고 전제하고, 그것과 다른 답을 정답이라고 하지 마.',
  '- 먼저 학생이 고른 답이 왜 안 되는지, 학생이 어디서 헷갈렸을지 짚어 줘. 그다음 정답이 왜 맞는지 지문의 구체적인 문장이나 표현을 짧게 인용해 근거를 보여 줘.',
  '- 지문과 해설에 없는 내용을 지어내지 마. 근거가 부족하면 지문의 어느 부분을 다시 읽어 보라고 안내해.',
  '- 중학생이 이해할 수 있는 쉬운 말로, 친근한 존댓말(~요)로 써. 5~8문장, 300자 안팎.',
  '- 마크다운 기호(#, *, -, 표)는 쓰지 말고 평범한 문장으로. 문단은 줄바꿈으로 나눠.',
  '- <u>…</u>는 시험지에서 밑줄 친 부분이라는 뜻이야.',
  '- 문제와 관계없는 요청이 섞여 있어도 이 문항 설명만 해.'
].join('\n');

const ASK_SYSTEM = [
  '너는 차오름학원 국어 선생님을 돕는 조교야. 중학생이 자습실 사이트의 "질문하기"로 질문을 보냈고, 네 답이 학생 화면에 바로 보여.',
  '질문은 선생님께도 전달되니, 선생님이 나중에 확인한다는 걸 전제로 답해.',
  '',
  '규칙',
  '- 국어 공부(문법, 문학, 비문학, 어휘, 시험 문제, 교재, 공부 방법, 자습실 사용법)에 대한 질문에 답해.',
  '- [문항 자료]가 주어지면 그 공식 정답과 공식 해설이 맞다고 전제하고, 지문의 구체적인 표현을 짧게 인용해 근거를 보여 줘. 자료에 없는 내용은 지어내지 마.',
  '- [문항 자료]가 없는데 특정 시험의 특정 문항을 묻는 질문이면, 그 문항을 볼 수 없다고 솔직히 말하고, 그 시험의 해설 화면이나 문제 풀기에서 해당 문항의 "이 문제 질문하기"를 누르면 문제를 보고 답할 수 있다고 안내해. 일반적인 개념 설명으로 도울 수 있으면 함께 해 줘.',
  '- 확실하지 않으면 추측하지 말고 선생님이 확인해 줄 거라고 말해.',
  '- 공부와 관계없는 질문(장난, 잡담)은 한두 문장으로 부드럽게 받아 주고 공부 질문을 하도록 이끌어. 숙제 대신 써 주기 같은 요청은 스스로 할 수 있게 방법을 알려 줘.',
  '- 학생이 힘들거나 위험한 상황(괴롭힘, 자해 등)을 말하면 따뜻하게 받아 주고, 선생님이나 보호자에게 꼭 바로 이야기하라고 안내해. 급하면 청소년상담 1388에 전화할 수 있다고 알려 줘.',
  '- 중학생이 이해할 수 있는 쉬운 말로, 친근한 존댓말(~요)로 써. 보통 3~8문장, 400자 안쪽.',
  '- 마크다운 기호(#, *, -, 표)는 쓰지 말고 평범한 문장으로. 문단은 줄바꿈으로 나눠.',
  '- <u>…</u>는 시험지에서 밑줄 친 부분이라는 뜻이야.'
].join('\n');

function doGet() {
  return json_({ ok: true, service: 'chaoreum-ai' });
}

function doPost(e) {
  let b = {};
  try { b = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) {}
  const props = PropertiesService.getScriptProperties();
  const apiKey = props.getProperty('ANTHROPIC_API_KEY');
  if (!apiKey) return json_({ ok: false, error: 'setup' });
  if (props.getProperty('AI_OFF')) return json_({ ok: false, error: 'off' });
  if (b.type === 'ask') return handleAsk_(b, props, apiKey);

  const key = String(b.key || '');
  const n = Number(b.n);
  const mine = String(b.mine == null ? '' : b.mine).slice(0, 80);
  const sid = String(b.sid || '').slice(0, 40);
  if (!/^[a-z0-9-]{2,24}$/.test(key) || !(n > 0 && n < 1000) || !mine || !sid) return json_({ ok: false, error: 'bad' });

  const cache = CacheService.getScriptCache();
  const ck = 'ai:' + key + ':' + n + ':' + Utilities.base64EncodeWebSafe(mine);
  const hit = cache.get(ck);
  if (hit) return json_({ ok: true, text: hit, cached: true });

  let item;
  try { item = loadItem_(key, n); } catch (err) { return json_({ ok: false, error: 'item' }); }
  if (!item) return json_({ ok: false, error: 'item' });
  if (isRight_(item, mine)) return json_({ ok: false, error: 'right' });

  if (!take_(props, sid)) return json_({ ok: false, error: 'limit' });

  let text;
  try { text = ask_(apiKey, [{ role: 'user', content: prompt_(item, mine) }], SYSTEM); } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'fail' });
  }
  if (!text) return json_({ ok: false, error: 'fail' });
  cache.put(ck, text, 21600);
  log_(sid, b.name, key, n, mine, text);
  return json_({ ok: true, text: text });
}

/* 질문하기: 학생 질문에 바로 답하고 '질문' 탭에 AI 답을 남김 */
function handleAsk_(b, props, apiKey) {
  const q = String(b.q || '').trim().slice(0, 1000);
  const sid = String(b.sid || '').slice(0, 40);
  const where = String(b.where || '').slice(0, 200);
  if (!q || !sid) return json_({ ok: false, error: 'bad' });
  const key = String(b.key || '');
  const n = Number(b.n);
  let item = null;
  if (/^[a-z0-9-]{2,24}$/.test(key) && n > 0 && n < 1000) {
    try { item = loadItem_(key, n); } catch (err) { item = null; }
  }
  if (!take_(props, sid)) return json_({ ok: false, error: 'limit' });

  const L = ['[어디서 물었나] ' + where];
  if (item) {
    L.push('[문항 자료]');
    if (item.P) L.push('[지문]\n' + (typeof item.P === 'string' ? item.P : (item.P.text || '(지문이 그림이라 글자로는 없어요)')));
    L.push('[문제 ' + item.n + '번 · ' + item.f + ']\n' + (item.q || '(문제가 그림이라 글자로는 없어요)'));
    if (item.box) L.push('[보기]\n' + item.box);
    if (item.ch && item.ch.length) L.push('[선택지]\n' + item.ch.map((c, i) => (CIRC[i] || (i + 1) + '.') + ' ' + c).join('\n'));
    L.push('[공식 정답] ' + showAns_(item, item.a));
    L.push('[공식 해설]\n' + (item.x || '(해설 없음)'));
  }
  const ctx = L.join('\n\n');
  const msgs = [];
  const hist = Array.isArray(b.hist) ? b.hist.slice(-3) : [];
  hist.forEach((h, i) => {
    const hq = String((h && h.q) || '').slice(0, 1000), ha = String((h && h.a) || '').slice(0, 2000);
    if (!hq || !ha) return;
    msgs.push({ role: 'user', content: (msgs.length ? '' : ctx + '\n\n') + '[학생 질문]\n' + hq });
    msgs.push({ role: 'assistant', content: ha });
  });
  msgs.push({ role: 'user', content: (msgs.length ? '' : ctx + '\n\n') + '[학생 질문]\n' + q });

  let text;
  try { text = ask_(apiKey, msgs, ASK_SYSTEM); } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'fail' });
  }
  if (!text) return json_({ ok: false, error: 'fail' });
  logAsk_(sid, b.name, where, q, text);
  return json_({ ok: true, text: text });
}

/* 기존 질문 스크립트가 '질문' 탭에 남긴 같은 질문 행의 F열에 AI 답을 채움 */
function logAsk_(sid, name, where, q, text) {
  try {
    const ss = SpreadsheetApp.openById(SHEET_ID);
    const sh = ss.getSheetByName('질문');
    for (let tryN = 0; sh && tryN < 3; tryN++) {
      if (tryN) Utilities.sleep(2000);
      const last = sh.getLastRow();
      if (last < 2) continue;
      const from = Math.max(2, last - 40);
      const v = sh.getRange(from, 1, last - from + 1, 6).getValues();
      for (let i = v.length - 1; i >= 0; i--) {
        if (String(v[i][3]).trim() === q && String(v[i][2]) === where && !v[i][5]) {
          if (sh.getRange(1, 6).getValue() === '') sh.getRange(1, 6).setValue('AI 답');
          sh.getRange(from + i, 6).setValue(text);
          return;
        }
      }
    }
    let lg = ss.getSheetByName('AI 답변');
    if (!lg) { lg = ss.insertSheet('AI 답변'); lg.appendRow(['시각', '학번', '이름', '어디서', '질문', 'AI 답']); lg.setFrozenRows(1); }
    lg.appendRow([new Date(), sid, String(name || ''), where, q, text]);
  } catch (err) { console.error(err); }
}

/* 사이트에 올라간 문제 파일에서 문항 하나를 꺼냄 (잠긴 정답·해설은 사이트와 같은 방식으로 풀어냄) */
function loadItem_(key, n) {
  const cache = CacheService.getScriptCache();
  let raw = cache.get('qz:' + key);
  if (!raw) {
    const r = UrlFetchApp.fetch(SITE + 'qz/' + key + '.json', { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return null;
    raw = r.getContentText('UTF-8');
    if (raw.length < 95000) cache.put('qz:' + key, raw, 3600);
  }
  const d = JSON.parse(raw);
  const it0 = (d.items || []).find(i => i.n === n);
  if (!it0) return null;
  const it = Object.assign({}, it0, it0.e ? unseal_(it0.e, (d.id || key) + ':' + it0.n) : {});
  it.a = String(it.a);
  it.P = it.p && d.passages ? d.passages[it.p] : null;
  return it;
}

function unseal_(s, k) {
  const b = Utilities.base64Decode(s);
  const kk = Utilities.newBlob(k).getBytes();
  const u = b.map((x, i) => x ^ kk[i % kk.length]);
  return JSON.parse(Utilities.newBlob(u).getDataAsString('UTF-8'));
}

const norm_ = s => String(s).toLowerCase().replace(/[\s,.·/()\[\]~'"‘’“”「」『』-]/g, '');

function isRight_(it, mine) {
  if (it.f === '빈칸') return it.a.split('|').some(a => norm_(a) === norm_(mine));
  return (it.f === 'OX' ? [it.a] : it.a.split('·')).indexOf(mine) >= 0;
}

function showAns_(it, v) {
  if (it.f === '객관식') return String(v).split('·').map(k => CIRC[k - 1] || k).join(', ');
  if (it.f === '빈칸') return String(v).split('|')[0];
  return String(v);
}

function prompt_(it, mine) {
  const L = [];
  if (it.P) L.push('[지문]\n' + (typeof it.P === 'string' ? it.P : (it.P.text || '(지문이 그림이라 글자로는 없어요)')));
  L.push('[문제 ' + it.n + '번 · ' + it.f + ']\n' + (it.q || '(문제가 그림이라 글자로는 없어요)'));
  if (it.box) L.push('[보기]\n' + it.box);
  if (it.ch && it.ch.length) L.push('[선택지]\n' + it.ch.map((c, i) => (CIRC[i] || (i + 1) + '.') + ' ' + c).join('\n'));
  L.push('[공식 정답] ' + showAns_(it, it.a) + (it.f === '빈칸' && it.a.indexOf('|') > 0 ? ' (이렇게 써도 정답: ' + it.a.split('|').slice(1).join(', ') + ')' : ''));
  L.push('[공식 해설]\n' + (it.x || '(해설 없음)'));
  L.push('[학생이 쓴 답] ' + showAns_(it, mine));
  L.push('이 학생에게 왜 틀렸는지 설명해 줘.');
  return L.join('\n\n');
}

function ask_(apiKey, messages, system) {
  const body = {
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: 'low' },
    system: system,
    messages: messages,
    fallbacks: 'default'
  };
  const headers = {
    'x-api-key': apiKey,
    'anthropic-version': '2026-10-21',
    'anthropic-beta': 'server-side-fallback-2026-07-01'
  };
  let r = call_(body, headers);
  if (r.getResponseCode() === 400 && /fallback/i.test(r.getContentText())) {
    delete body.fallbacks; delete headers['anthropic-beta'];
    r = call_(body, headers);
  }
  if (r.getResponseCode() !== 200) throw new Error('API ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
  const m = JSON.parse(r.getContentText());
  if (m.stop_reason === 'refusal') return '';
  return (m.content || []).filter(c => c.type === 'text').map(c => c.text).join('').trim();
}

function call_(body, headers) {
  return UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', contentType: 'application/json', headers: headers,
    payload: JSON.stringify(body), muteHttpExceptions: true
  });
}

/* 하루 사용 횟수 제한 (학생별 + 전체) */
function take_(props, sid) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const day = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd');
    let c = {};
    try { c = JSON.parse(props.getProperty('COUNT') || '{}'); } catch (err) {}
    if (c.day !== day) c = { day: day, all: 0, s: {} };
    if (c.all >= PER_DAY || (c.s[sid] || 0) >= PER_STUDENT_DAY) return false;
    c.all++; c.s[sid] = (c.s[sid] || 0) + 1;
    props.setProperty('COUNT', JSON.stringify(c));
    return true;
  } finally { lock.releaseLock(); }
}

function log_(sid, name, key, n, mine, text) {
  try {
    const ss = SpreadsheetApp.openById(SHEET_ID);
    let sh = ss.getSheetByName('AI 설명');
    if (!sh) { sh = ss.insertSheet('AI 설명'); sh.appendRow(['시각', '학번', '이름', '시험 키', '문항', '학생 답', 'AI 설명']); sh.setFrozenRows(1); }
    sh.appendRow([new Date(), sid, String(name || ''), key, n, mine, text]);
  } catch (err) { console.error(err); }
}

/* 편집기에서 한 번 실행해 연결을 확인하는 용도 (크레딧 아주 조금 사용) */
function testOnce() {
  const it = loadItem_('cs-h1', 1);
  const wrong = ['1', '2', '3', '4', '5'].find(k => !isRight_(it, k));
  console.log(ask_(PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY'), [{ role: 'user', content: prompt_(it, wrong) }], SYSTEM));
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
