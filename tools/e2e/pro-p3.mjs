// P3 E2E — 설계 변경 이력 되돌리기·되돌리기 취소, 불러오기 시 세부 학과 유지, 전체 백업 → 새 브라우저 복원 무손실, 병합·잘못된 파일 거부
// 실행: PW=/경로/playwright/index.mjs node tools/e2e/pro-p3.mjs
import fs from 'node:fs';
import path from 'node:path';
import { chromium, E2E } from './_env.mjs';

const results = [];
const check = (name, ok, got) => results.push({ name, ok: !!ok, got });
const browser = await chromium.launch({});
const NAME = '테스트-p3';

function watch(page) {
  const errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push(e.message));
  page.on('dialog', d => d.accept());   // 되돌리기·백업 확인 창은 [확인]
  return errs;
}
const homeSubs = page => page.locator('#homeGrid .hs b').allInnerTexts();
const goHome = async page => { await page.click('#steps button[data-step="home"]'); await page.waitForTimeout(400); };
const openSnaps = async page => { if (!(await page.locator('#snapBox').getAttribute('open') !== null)) await page.click('#snapBox summary'); await page.waitForTimeout(150); };
const restoreBy = async (page, label) => {
  await openSnaps(page);
  await page.locator('#snapList li', { hasText: label }).first().locator('button').click();
  await page.waitForTimeout(1500);
};
const jinroKeys = page => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('jinro.')));

/* ---------- 브라우저 A: 설계 → 이력 → 되돌리기 → 백업 ---------- */
const ctxA = await browser.newContext({ viewport: { width: 1300, height: 900 }, acceptDownloads: true });
const A = await ctxA.newPage(); const errA = watch(A);
await A.goto(E2E.BASE, { waitUntil: 'networkidle' }); await A.waitForTimeout(500);
await A.check('#nameConsent'); await A.fill('#nameInput', NAME); await A.click('#addStudentBtn'); await A.waitForTimeout(200);
await A.click('#toSchool'); await A.waitForTimeout(300);
await A.fill('#schoolSearch', '경기고'); await A.waitForTimeout(400);
await A.click('#acList button'); await A.waitForTimeout(700);
await A.click('#steps button[data-step="major"]'); await A.waitForTimeout(300);
await A.click('#fields .field[data-id="eng"]'); await A.waitForTimeout(500);
await A.click('#progGrid .progcard:not(.soon)'); await A.waitForTimeout(400);
await A.click('#steps button[data-step="design"]'); await A.waitForTimeout(400);
await A.click('#applyRec'); await A.waitForTimeout(300);
await A.click('#genDesign'); await A.waitForTimeout(500);
await goHome(A);
const title = await A.locator('#homeTitle').innerText();
const designed = await homeSubs(A);
check('설계 완료 — 홈 과목 있음', designed.length >= 10, designed.length);

/* 선택 초기화 → 이력에서 되돌리기 */
await A.click('#steps button[data-step="design"]'); await A.waitForTimeout(300);
await A.click('#resetBtn'); await A.waitForTimeout(300);
await goHome(A);
check('초기화 후 홈 과목 0', (await homeSubs(A)).length === 0);
await openSnaps(A);
const snapN = await A.locator('#snapList li').count();
check('변경 이력 3개 이상 (학교·계열·학과·자동 선택·초기화)', snapN >= 3, snapN);
check('같은 상태에 이어진 작업 이름이 붙음', (await A.locator('#snapList li b').allInnerTexts()).some(t => t.includes('학과 선택 · 권장 과목 자동 선택')));
check('맨 위 = 지금 상태(되돌리기 버튼 없음)', (await A.locator('#snapList li').first().locator('button').count()) === 0);
await restoreBy(A, '권장 과목 자동 선택');
const back = await homeSubs(A);
check('되돌리기 → 초기화 전 과목 그대로', JSON.stringify(back) === JSON.stringify(designed), back.length + ' vs ' + designed.length);
check('되돌리기 후에도 세부 학과 유지', (await A.locator('#homeTitle').innerText()) === title, await A.locator('#homeTitle').innerText());
check('되돌린 뒤 탐구 주제도 다시 보임', (await A.locator('#homeGrid .ht').count()) > 0);
check('이력에 "되돌리기 직전" 남음', (await A.locator('#snapList li', { hasText: '되돌리기 직전' }).count()) === 1);
await restoreBy(A, '되돌리기 직전');
check('되돌리기 취소 → 다시 초기화 상태', (await homeSubs(A)).length === 0);
await restoreBy(A, '권장 과목 자동 선택');
check('다시 되돌리기 → 과목 복구', (await homeSubs(A)).length === designed.length);

/* 새로 고침 후 불러오기 — 세부 학과(programId)가 지워지지 않는지 (1.1까지의 버그) */
await A.reload({ waitUntil: 'networkidle' }); await A.waitForTimeout(600);
await A.selectOption('#profileSel', NAME); await A.click('#loadBtn'); await A.waitForTimeout(1500);
check('새로 고침 → 불러오기 후 세부 학과 유지', (await A.locator('#homeTitle').innerText()) === title, await A.locator('#homeTitle').innerText());
check('불러오기 후 과목 유지', (await homeSubs(A)).length === designed.length);

/* 전체 백업 */
await A.click('#steps button[data-step="start"]'); await A.waitForTimeout(300);
const dl = A.waitForEvent('download');
await A.click('#backupBtn');
const file = path.join(E2E.SHOTS, 'p3-backup.json');
await (await dl).saveAs(file);
const bk = JSON.parse(fs.readFileSync(file, 'utf8'));
check('백업 파일 형식 (app·kind·count)', bk.app === 'jinro-roadmap-pro' && bk.kind === 'backup' && bk.count === 1, JSON.stringify({ app: bk.app, kind: bk.kind, count: bk.count }));
check('백업에 이력 포함', (bk.snapshots[NAME] || []).length >= 3, (bk.snapshots[NAME] || []).length);
check('백업에 생기부 원문 없음', !JSON.stringify(bk).includes('"raw"'));
const snapsA = await A.evaluate(n => Store.snap.list(n).length, NAME);
check('A: jinro.* 키 0', !(await jinroKeys(A)).length);
check('A: 콘솔 오류 0', !errA.length, errA.join(' | '));

/* ---------- 브라우저 B(새 기기): 복원 ---------- */
const ctxB = await browser.newContext({ viewport: { width: 1300, height: 900 } });
const B = await ctxB.newPage(); const errB = watch(B);
await B.goto(E2E.BASE, { waitUntil: 'networkidle' }); await B.waitForTimeout(500);
await B.setInputFiles('#restoreFile', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
await B.waitForTimeout(300);
check('다른 파일 거부', (await B.locator('#banners .banner.err').last().innerText()).includes('백업 파일이 아닙니다'));
await B.setInputFiles('#restoreFile', { name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{not json') });
await B.waitForTimeout(300);
check('JSON 아닌 파일 거부', (await B.locator('#banners .banner.err').last().innerText()).includes('읽지 못했습니다'));
check('거부된 파일은 아무것도 저장 안 함', (await B.evaluate(() => Store.list().length)) === 0);

await B.setInputFiles('#restoreFile', file); await B.waitForTimeout(500);
check('복원 안내 — 1명 추가', (await B.locator('#banners').innerText()).includes('새로 추가 1'));
const same = await B.evaluate(([n, exp]) => JSON.stringify(Store.get(n)) === JSON.stringify(exp), [NAME, bk.profiles[NAME]]);
check('복원 무손실 — 프로필이 백업과 같음', same);
check('복원 — 이력 개수 같음', (await B.evaluate(n => Store.snap.list(n).length, NAME)) === snapsA);
await B.selectOption('#profileSel', NAME); await B.click('#loadBtn'); await B.waitForTimeout(1500);
check('B: 불러오기 → 같은 학과', (await B.locator('#homeTitle').innerText()) === title);
check('B: 같은 과목', JSON.stringify(await homeSubs(B)) === JSON.stringify(designed));

await B.setInputFiles('#restoreFile', file); await B.waitForTimeout(500);
check('같은 파일 다시 복원 → 더 최근 기록 유지', (await B.locator('#banners').innerText()).includes('유지 1'));
check('B: jinro.* 키 0', !(await jinroKeys(B)).length);
check('B: 콘솔 오류 0', !errB.length, errB.join(' | '));

await browser.close();
const w = Math.max(...results.map(r => r.name.length));
results.forEach(r => console.log(`${r.ok ? '✅' : '❌'} ${r.name.padEnd(w)}${r.ok || r.got === undefined ? '' : '  → ' + String(r.got).slice(0, 200)}`));
const fail = results.filter(r => !r.ok).length;
console.log(`\n${results.length - fail}/${results.length} 통과`);
process.exit(fail ? 1 : 0);
