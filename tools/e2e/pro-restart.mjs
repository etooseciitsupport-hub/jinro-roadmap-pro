// 처음부터 다시 하기 E2E — 다시 만들기(기록 유지·되돌리기), 도중에 나가기, 실패 때 원상 유지, 모두 지우기, 뒤로 가기, 생기부 이수 과목
// 실행: PW=/경로/playwright/index.mjs node tools/e2e/pro-restart.mjs
import path from 'node:path';
import { chromium, E2E } from './_env.mjs';

const results = [];
const check = (name, ok, got) => results.push({ name, ok: !!ok, got });
const browser = await chromium.launch({});
const PHONE = { viewport: { width: 375, height: 812 }, fresh: true };
const PC = { viewport: { width: 1280, height: 860 }, fresh: true };
async function open(opt) {
  const ctx = await browser.newContext(opt), page = await ctx.newPage(), errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(E2E.BASE, { waitUntil: 'networkidle' });
  return { ctx, page, errs };
}
const title = p => p.locator('#onbTitle').innerText();
const pick = async (p, name) => { await p.locator('#onb .ch', { hasText: name }).first().click(); await p.waitForTimeout(250); };
const made = p => p.waitForSelector('#homeGrid .hcol li[data-sub]');
const saved = p => p.evaluate(() => Store.get(Store.lastUsed()));
const sheetOpen = p => p.locator('#sheet').isVisible();
async function first(p, school, major, name) {
  await p.waitForSelector('#onb:not([hidden])');
  await p.locator('.onb-foot .btn').first().click(); await pick(p, '2학년부터');
  await p.fill('#onb input', school); await pick(p, school); await p.fill('#onb input', major); await pick(p, major);
  if (name) { await p.fill('#onb input[type=text]', name); await p.check('#onbConsent'); await p.locator('.onb-foot .btn').first().click(); } else await p.click('.onb-foot .ghost');
  await made(p);
}
async function openRestart(p) {
  if (await p.locator('#navMore').isVisible()) { await p.click('#navMore'); await p.waitForTimeout(280); }
  await p.click('#restartBtn'); await p.waitForTimeout(280);
}

/* 1. 휴대폰 · 다시 만들기 */
async function redo() {
  const { ctx, page: p, errs } = await open(PHONE);
  await first(p, '압구정고등학교', '컴퓨터공학과', '새봄');
  /* 생기부 진단·성적이 있던 학생으로 만든다 (가짜 자료) */
  await p.evaluate(() => { const x = Store.get(Store.lastUsed()); x.grades = { source: '시험', rows: [] }; x.record = { consent: true, diagnosis: null, mark: '시험 기록', sections: { activities: [], setuk: [{ subject: '물리학', grade: 2, text: '시험용 문장' }], applied: true } }; Store.save(x); });
  await p.goto(E2E.BASE, { waitUntil: 'networkidle' }); await made(p);
  const before = await saved(p);

  await openRestart(p);
  check('더보기에서 열면 선택 화면이 뜬다', await sheetOpen(p) && (await p.locator('#shTitle').innerText()) === '처음부터 다시 하기' && !(await p.locator('#navSheet').isVisible()));
  check('다시 만들기가 먼저, 지우기가 나중', (await p.locator('#sheet .ch b').allTextContents()).join() === '이 로드맵 다시 만들기,모두 지우고 새로 시작');
  check('화면 가로 넘침 0', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.screenshot({ path: path.join(E2E.SHOTS, 'restart-phone.png') });
  await p.goBack(); await p.waitForTimeout(250);
  check('뒤로 가기 한 번 → 선택 화면만 닫힌다', !(await sheetOpen(p)) && await p.locator('#p-home').isVisible() && !(await p.locator('#navSheet').isVisible()));

  await openRestart(p); await p.locator('#sheet .ch').first().click(); await p.waitForTimeout(350);
  check('학년 질문부터 시작한다', (await title(p)).includes('몇 학년'));
  check('전에 고른 답이 표시된다', (await p.locator('#onb .ch.on b').innerText()) === '2학년부터');
  await p.screenshot({ path: path.join(E2E.SHOTS, 'restart-grade.png') });
  await pick(p, '2학년부터');
  check('지금 학교가 맨 위', (await p.locator('#onb .ch b').first().innerText()) === '압구정고등학교');
  await p.fill('#onb input', '창동고'); await pick(p, '창동고등학교');
  await p.click('.onb-x'); await p.waitForTimeout(250);
  check('도중에 나가면 저장된 것이 그대로', JSON.stringify(await saved(p)) === JSON.stringify(before) && (await p.locator('#homeTitle').innerText()) === '컴퓨터공학과');
  check('나간 뒤 화면이 스크롤된다', !(await p.evaluate(() => document.body.classList.contains('locked-scroll'))));

  await openRestart(p); await p.locator('#sheet .ch').first().click(); await p.waitForTimeout(350);
  await pick(p, '2학년부터'); await p.fill('#onb input', '창동고'); await pick(p, '창동고등학교');
  if ((await title(p)).includes('과정')) await pick(p, '일반과정');
  await p.fill('#onb input', '사학과'); await pick(p, '사학과');
  await p.waitForSelector('#onb', { state: 'hidden' }); await made(p); await p.waitForTimeout(300);
  const now = await saved(p);
  check('이름을 다시 묻지 않고 바로 만든다', (await p.locator('#homeTitle').innerText()) === '사학과');
  check('같은 학생이 바뀐다(새로 늘지 않음)', (await p.evaluate(() => Store.list().length)) === 1 && now.studentKey === '새봄' && now.nameConsent === true);
  check('학교·학과·과목이 새것', now.schoolName === '창동고등학교' && now.programId !== before.programId && now.chosenSubjects.length > 0 && now.chosenSubjects.join() !== before.chosenSubjects.join());
  check('생기부 진단·성적은 남는다', now.record && now.record.mark === '시험 기록' && now.grades && now.grades.source === '시험');
  check('생기부에 적힌 과목은 새 학교에서도 들은 과목', now.takenSubjects.includes('물리학') && !now.chosenSubjects.includes('물리학'), now.takenSubjects);
  check('되돌리는 방법을 알린다', (await p.locator('#banners').innerText()).includes('변경 이력'));
  const snaps = await p.evaluate(() => Store.snap.list(Store.lastUsed()).map(x => x.label));
  check('변경 이력에 직전 상태가 있다', snaps.some(x => x.includes('다시 만들기 직전')), snaps);

  p.on('dialog', d => d.accept());
  await p.click('#snapBox summary');
  await p.locator('#snapList li', { hasText: '다시 만들기 직전' }).last().locator('button').click();
  await p.waitForFunction(() => document.querySelector('#homeTitle').textContent === '컴퓨터공학과'); await p.waitForTimeout(500);
  const back = await saved(p);
  check('이전 설계로 되돌아간다', back.schoolId === before.schoolId && back.chosenSubjects.slice().sort().join() === before.chosenSubjects.slice().sort().join());
  check('휴대폰 콘솔 오류 0', !errs.length, errs); await ctx.close();
}

/* 2. PC · 모두 지우기 — 다른 학생은 남는다 */
async function wipe() {
  const { ctx, page: p, errs } = await open(PC);
  await first(p, '압구정고등학교', '컴퓨터공학과', '남길학생');
  await p.click('#steps button[data-step="start"]'); await p.click('#startOnb');
  await first(p, '압구정고등학교', '사학과', '지울학생');
  let accept = false, msg = '';
  p.on('dialog', d => { msg = d.message(); accept ? d.accept() : d.dismiss(); });
  await openRestart(p); await p.screenshot({ path: path.join(E2E.SHOTS, 'restart-pc.png') });
  await p.locator('#sheet .ch').nth(1).click(); await p.waitForTimeout(250);
  check('지우기 전에 이름을 보여 주고 한 번 더 묻는다', msg.includes('지울학생') && msg.includes('되돌릴 수 없습니다'), msg);
  check('취소하면 지우지 않는다', (await p.evaluate(() => Store.list().length)) === 2 && await sheetOpen(p));
  accept = true;
  await Promise.all([p.waitForEvent('load'), p.locator('#sheet .ch').nth(1).click()]);
  await p.waitForSelector('#onb:not([hidden])');
  check('지우고 나면 첫 질문 화면', (await title(p)).includes('우리 학교에서 들을 과목'));
  check('고른 학생만 지워진다', (await p.evaluate(() => Store.list().join())) === '남길학생');
  check('지운 학생의 이력도 없다', !(await p.evaluate(() => JSON.stringify(localStorage))).replace(/"jrp.lastProfile":"[^"]*"/, '').includes('지울학생'));
  await p.goto(E2E.BASE, { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  check('첫 질문은 지운 직후 한 번만', !(await p.locator('#onb').isVisible()));
  await openRestart(p);
  check('연 학생이 없으면 바로 질문으로', await p.locator('#onb').isVisible() && !(await sheetOpen(p)));
  check('PC 콘솔 오류 0', !errs.length, errs); await ctx.close();
}

/* 3. 3학년 · 들은 과목과 생기부 이수 과목 */
async function grade3() {
  const { ctx, page: p, errs } = await open(PC);
  await p.locator('.onb-foot .btn').first().click(); await pick(p, '3학년만');
  await p.fill('#onb input', '경기고'); await pick(p, '경기고등학교'); await pick(p, '일반과정'); await pick(p, '기계공학과');
  for (const s of ['물리학', '기하']) await p.locator('.onb-pool button').filter({ hasText: new RegExp(`^${s}$`) }).click();
  await p.locator('.onb-foot .btn').first().click(); await p.click('.onb-foot .ghost'); await made(p);
  await openRestart(p); await p.locator('#sheet .ch').first().click(); await p.waitForTimeout(350);
  await pick(p, '3학년만'); await pick(p, '경기고등학교'); await pick(p, '일반과정'); await pick(p, '기계공학과');
  check('같은 학교면 들은 과목이 골라져 있다', (await p.locator('.onb-pool button.on').allTextContents()).sort().join() === '기하,물리학');
  await p.locator('.onb-pool button').filter({ hasText: /^기하$/ }).click(); await p.locator('.onb-foot .btn').first().click();
  await p.waitForSelector('#onb', { state: 'hidden' }); await made(p); await p.waitForTimeout(300);
  const x = await saved(p);
  check('바꾼 들은 과목으로 만든다', x.takenSubjects.join() === '물리학' && !x.chosenSubjects.includes('물리학'), x.takenSubjects);
  check('3학년 콘솔 오류 0', !errs.length, errs); await ctx.close();
}

/* 4. 만드는 도중 자료를 못 읽으면 원래 기록이 남는다 */
async function fail() {
  const { ctx, page: p } = await open(PHONE);
  await first(p, '압구정고등학교', '컴퓨터공학과');
  await openRestart(p); await p.locator('#sheet .ch').first().click(); await p.waitForTimeout(350);
  const before = await saved(p);
  await pick(p, '2학년부터'); await pick(p, '압구정고등학교'); await p.fill('#onb input', '사학과');
  await p.evaluate(() => { const h = window.JinroHost, f = h.autoSelect; h.autoSelect = () => { h.autoSelect = f; throw new Error('시험용 실패'); }; });
  await pick(p, '사학과'); await p.waitForSelector('#onb [role=alert]');
  check('실패하면 저장된 기록은 원래대로', (({ updatedAt, ...a }, { updatedAt: _, ...b }) => JSON.stringify(a) === JSON.stringify(b))(await saved(p), before));
  await p.locator('#onb button', { hasText: '원래 로드맵으로' }).click(); await made(p); await p.waitForTimeout(400);
  check('원래 로드맵으로 돌아간다', (await p.locator('#homeTitle').innerText()) === '컴퓨터공학과' && !(await p.locator('#onb').isVisible()));
  await ctx.close();
}

await Promise.all([redo(), wipe(), grade3(), fail()].map((x, i) => x.catch(e => check(`흐름 ${i + 1} 끝까지 진행`, false, e.message.slice(0, 400)))));
await browser.close();
results.forEach(r => console.log(r.ok ? '✅' : '❌', r.name, r.ok || r.got === undefined ? '' : JSON.stringify(r.got)));
console.log(`${results.filter(r => r.ok).length}/${results.length} 통과`);
process.exit(results.every(r => r.ok) ? 0 : 1);
