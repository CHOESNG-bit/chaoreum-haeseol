/**
 * 차오름 자습실 선생님 페이지용 앱스 스크립트 (기존 스크립트와 별개)
 *
 * 설치 방법
 * 1. script.google.com 에서 [새 프로젝트]를 만들고 이 코드를 통째로 붙여 넣습니다.
 * 2. 아래 PASSWORD 를 선생님들과 나눌 비밀번호로 바꿉니다.
 * 3. [배포 > 새 배포 > 유형: 웹 앱] → 실행: 나 / 액세스 권한: 모든 사용자 → 배포.
 *    처음 한 번 권한 승인 창이 뜨면 허용합니다.
 * 4. 나온 /exec 주소를 teacher.html 의 API_URL 에 넣습니다.
 *
 * 비밀번호를 바꾸려면 PASSWORD 를 고친 뒤 [배포 관리 > 수정 > 새 버전]으로 다시 배포하세요.
 * 기록 시트는 읽기만 하고 아무것도 쓰지 않습니다.
 */
const PASSWORD = '여기에 비밀번호';
const SHEET_ID = '1W2XQ4aGKrYmF4gnJKRVgXAnjiNpMjWYuma4F6DtORh4'; // 자습실 질문·풀이 기록

function doGet() {
  return json_({ ok: true, service: 'chaoreum-teacher' });
}

function doPost(e) {
  let b = {};
  try { b = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) {}
  if (!PASSWORD || PASSWORD === '여기에 비밀번호') return json_({ ok: false, error: 'setup' });
  if (String(b.pw || '') !== PASSWORD) { Utilities.sleep(800); return json_({ ok: false, error: 'pw' }); }
  const ss = SpreadsheetApp.openById(SHEET_ID);
  return json_({ ok: true, rec: rows_(ss, '풀이 기록', 10), qs: rows_(ss, '질문', 5), at: Date.now() });
}

function rows_(ss, name, cols) {
  const sh = ss.getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, cols).getValues()
    .filter(r => r.some(v => v !== '' && v !== null))
    .map(r => r.map(v => v instanceof Date ? v.getTime() : v));
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
