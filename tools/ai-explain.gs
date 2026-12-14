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
  try { text = ask_(apiKey, prompt_(item, mine)); } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'fail' });
  }
  if (!text) return json_({ ok: false, error: 'fail' });
  cache.put(ck, text, 21600);
  log_(sid, b.name, key, n, mine, text);
  return json_({ ok: true, text: text });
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

function ask_(apiKey, userText) {
  const body = {
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: 'low' },
    system: SYSTEM,
    messages: [{ role: 'user', content: userText }],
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
  console.log(ask_(PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY'), prompt_(it, wrong)));
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
