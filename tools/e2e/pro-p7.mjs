// P7 E2E — 처음 여는 학생(휴대폰): 질문형 시작 → 로드맵, 과목 시트, 뒤로 가기, 다시 열기, 3학년·없는 학교·이름 동의, PC·휴대폰 화면 넘침과 옛 용어 0
// 실행: PW=/경로/playwright/index.mjs node tools/e2e/pro-p7.mjs
import { chromium, E2E } from './_env.mjs';

const results = [];
const check = (name, ok, got) => results.push({ name, ok: !!ok, got });
const browser = await chromium.launch({});
const PHONE = { viewport: { width: 375, height: 812 }, fresh: true };
async function open(opt) {
  const ctx = await browser.newContext(opt), page = await ctx.newPage(), errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(E2E.BASE, { waitUntil: 'networkidle' });
  return { ctx, page, errs };
}
const title = p => p.locator('#onbTitle').innerText();
const pick = async (p, name) => { await p.locator('#onb .ch', { hasText: name }).first().click(); await p.waitForTimeout(250); };
const primary = p => p.locator('.onb-foot .btn').first();
const hash = p => p.evaluate(() => location.hash);

/* 1. 2학년 · 이름 없이 · 휴대폰 */
async function phone() {
  const { ctx, page: p, errs } = await open(PHONE);
  await p.waitForSelector('#onb:not([hidden])');
  check('처음 열면 질문형 시작이 뜬다', true);
  await primary(p).click();
  await pick(p, '2학년부터');
  await p.fill('#onb input', '없는이름');
  check('없는 학교 — 만들 수 없다고 알린다', (await p.locator('.onb-none').innerText()).includes('편제표가 없어요'));
  await p.fill('#onb input', '압구정');
  await pick(p, '압구정고등학교');
  check('과정이 하나인 학교는 과정 질문을 건너뛴다', (await title(p)).includes('학과'));
  await p.click('.onb-back'); check('이전 질문으로 돌아간다', (await title(p)).includes('학교'));
  await pick(p, '압구정고등학교');
  await p.fill('#onb input', '컴퓨터'); await pick(p, '컴퓨터공학과');
  check('이름 저장은 동의해야 켜진다', await primary(p).isDisabled());
  await p.fill('#onb input[type=text]', '새봄'); check('이름만 쓰고 동의 안 하면 저장 불가', await primary(p).isDisabled());
  await p.click('.onb-foot .ghost');
  await p.waitForSelector('#homeGrid .hcol li[data-sub]');
  check('질문 끝 → 학과가 정해진 내 로드맵', (await p.locator('#homeTitle').innerText()) === '컴퓨터공학과');
  const subs = await p.locator('#homeGrid .hs b').allTextContents(), topics = await p.locator('#homeGrid .ht').count();
  check('과목과 탐구 주제가 채워져 있다', subs.length >= 5 && topics >= 4, `${subs.length}과목 ${topics}주제`);
  check('이름 없이 만들면 이름을 저장하지 않는다', await p.evaluate(() => { const x = Store.get(Store.lastUsed()); return x.studentName === '' && x.nameConsent === false; }));
  check('만든 직후 화면을 가리는 안내 0', (await p.locator('#banners .banner').count()) === 0);

  /* 과목 시트 */
  const row = p.locator('#homeGrid .hcol.on li[data-sub]').filter({ has: p.locator('.ht') }).first();
  const sub = await row.getAttribute('data-sub'); await row.click(); await p.waitForTimeout(250);
  check('과목을 누르면 상세 시트', (await p.locator('#shTitle').innerText()) === sub && (await p.locator('.sh-body').innerText()).includes('탐구 방법'));
  await p.goBack(); await p.waitForTimeout(200);
  check('뒤로 가기 → 시트만 닫힌다', !(await p.locator('#sheet').isVisible()) && await p.locator('#p-home').isVisible());
  await row.click(); await p.waitForTimeout(250);
  await p.locator('.sh-act button', { hasText: '빼기' }).click(); await p.waitForTimeout(400);
  check('시트에서 과목 빼기', !(await p.locator('#homeGrid .hs b').allTextContents()).includes(sub) && !(await p.locator('#sheet').isVisible()));

  /* 화면 이동과 뒤로 가기 */
  await p.click('#steps button[data-step="design"]'); await p.waitForTimeout(150);
  await p.click('#steps button[data-go="inq"]'); await p.waitForTimeout(150);
  check('탐구 탭 — 탐구 주제 화면', (await p.locator('#scrTitle').innerText()) === '탐구 주제' && await p.locator('#paneInq').isVisible());
  const f = p.locator('#designOut .inq.fold').first();
  const before = await f.locator('ol').isVisible(); await f.locator('.fold-btn').click();
  check('탐구 카드는 접혀 있다가 펼쳐진다', !before && await f.locator('ol').isVisible());
  await p.click('#steps button[data-step="report"]'); await p.waitForTimeout(600);
  await p.goBack(); await p.waitForTimeout(300);
  check('뒤로 가기 → 이전 화면', await p.locator('#p-design').isVisible(), await hash(p));
  await p.click('#navMore'); await p.waitForTimeout(300); await p.goBack(); await p.waitForTimeout(300);
  check('뒤로 가기 → 더보기만 닫힌다', !(await p.locator('#navSheet').isVisible()) && await p.locator('#p-design').isVisible());

  /* 모든 화면: 넘침·옛 용어·깨진 글자 */
  const bad = [];
  for (const st of ['home', 'design', 'report', 'major', 'school', 'record', 'snu', 'start']) {
    if (!['home', 'design', 'report'].includes(st)) { await p.click('#navMore'); await p.waitForTimeout(280); }
    await p.click(`#steps button[data-step="${st}"]`); await p.waitForTimeout(st === 'snu' || st === 'report' ? 900 : 250);
    const r = await p.evaluate(() => ({ over: document.documentElement.scrollWidth > innerWidth, step: /STEP ?\d/.test(document.body.innerText), undef: /undefined|\bnull\b|NaN/.test(document.body.innerText) }));
    if (r.over || r.step || r.undef) bad.push(st + JSON.stringify(r));
  }
  check('375px 8개 화면 — 가로 넘침·"STEP n"·깨진 값 0', !bad.length, bad.join(' '));

  /* 다시 열기 */
  await p.goto(E2E.BASE, { waitUntil: 'networkidle' }); await p.waitForSelector('#homeGrid .hcol li[data-sub]');
  check('다시 열면 바로 내 로드맵', (await p.locator('#homeTitle').innerText()) === '컴퓨터공학과' && !(await p.locator('#onb').isVisible()));
  check('다시 열어도 뺀 과목은 빠져 있다', !(await p.locator('#homeGrid .hs b').allTextContents()).includes(sub));
  await p.click('#navMore'); await p.waitForTimeout(280); await p.click('#steps button[data-step="start"]'); await p.waitForTimeout(200);
  await p.uncheck('#resumeChk');
  await p.goto(E2E.BASE, { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
  check('바로 보기를 끄면 학생 관리부터', await p.locator('#p-start').isVisible());

  /* 두 번째 로드맵 — 앞 학생 것이 섞이지 않는다 */
  await p.click('#startOnb'); await primary(p).click(); await pick(p, '2학년부터'); await p.fill('#onb input', '압구정'); await pick(p, '압구정'); await p.click('.onb-tabs button >> text=인문'); await pick(p, '아직 못 정했어요');
  await p.fill('#onb input[type=text]', '새봄'); await p.check('#onbConsent'); await primary(p).click();
  await p.waitForSelector('#p-home:not([hidden])'); await p.waitForTimeout(300);
  check('계열만 골라도 만들어진다', (await p.locator('#homeTitle').innerText()).includes('인문'));
  check('저장된 로드맵 2개', (await p.evaluate(() => Store.list().length)) === 2);
  await p.click('#navMore'); await p.waitForTimeout(280); await p.click('#steps button[data-step="start"]'); await p.click('#startOnb');
  await primary(p).click(); await pick(p, '2학년부터'); await pick(p, '압구정'); await p.fill('#onb input', '사학과'); await pick(p, '사학과');
  await p.fill('#onb input[type=text]', '새봄'); await p.check('#onbConsent');
  check('같은 이름은 막는다', await primary(p).isDisabled() && (await p.locator('.onb-err').innerText()).includes('이미 저장된'));
  await p.click('.onb-x'); await p.goto(E2E.BASE, { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  check('휴대폰 콘솔 오류 0', !errs.length, errs.join(' | ')); await ctx.close();
}

/* 2. 3학년 · 과정 2개 · PC */
async function grade3() {
  const { ctx, page: p, errs } = await open({ viewport: { width: 1280, height: 860 }, fresh: true });
  await primary(p).click(); await pick(p, '3학년만'); await p.fill('#onb input', '경기고'); await pick(p, '경기고등학교');
  check('과정이 둘이면 과정을 묻는다', (await title(p)).includes('과정')); await pick(p, '일반과정');
  await pick(p, '기계공학과');
  check('3학년 — 들은 과목을 묻는다', (await title(p)).includes('들은 과목'));
  for (const s of ['물리학', '기하']) await p.locator('.onb-pool button').filter({ hasText: new RegExp(`^${s}$`) }).click();
  check('고른 수가 단추에 보인다', (await primary(p).innerText()).includes('2과목')); await primary(p).click();
  await p.click('.onb-foot .ghost'); await p.waitForSelector('#homeGrid .hcol li[data-sub]');
  const past = await p.locator('#homeGrid .hcol.past .hs b').allTextContents();
  check('들은 과목은 이수 완료 칸에', past.sort().join() === '기하,물리학', past.join());
  await p.locator('#homeGrid .hcol.past li').first().click(); await p.waitForTimeout(200);
  check('들은 과목 시트에는 [빼기] 없음', (await p.locator('.sh-act button', { hasText: '빼기' }).count()) === 0);
  await p.keyboard.press('Escape'); await p.waitForTimeout(200); check('Esc 로 시트 닫기', !(await p.locator('#sheet').isVisible()));
  check('PC — 왼쪽 메뉴에 모든 화면이 보인다', (await p.locator('#steps button[data-step]:visible').count()) === 8 && !(await p.locator('#navMore').isVisible()));
  check('PC 콘솔 오류 0', !errs.length, errs.join(' | ')); await ctx.close();
}

/* 3. 학교에 해당 과목이 없는 학과 — 빈 로드맵의 이유를 알린다 */
async function empty() {
  const { ctx, page: p } = await open(PHONE);
  await primary(p).click(); await pick(p, '2학년부터'); await p.fill('#onb input', '경기고'); await pick(p, '경기고등학교'); await pick(p, '일반과정');
  await p.fill('#onb input', '디자인'); await pick(p, '디자인학과'); await p.click('.onb-foot .ghost'); await p.waitForSelector('#homeGrid .hcol');
  check('학교에 없는 핵심 과목과 대안을 알린다', (await p.locator('#homeMiss').innerText()).includes('미술 창작') && (await p.locator('#homeGrid .hcol.on').innerText()).includes('직접 골라'));
  await ctx.close();
}

/* 4. 나가기 */
async function leave() {
  const { ctx, page: p } = await open(PHONE);
  await p.click('.onb-x'); await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  check('나간 뒤 다시 열면 질문을 강요하지 않는다', !(await p.locator('#onb').isVisible()) && await p.locator('#startOnb').isVisible()); await ctx.close();
}

for (const r of await Promise.allSettled([phone(), grade3(), empty(), leave()])) if (r.status === 'rejected') check('흐름이 끝까지 진행됨', false, r.reason.message);
await browser.close();
results.forEach(r => console.log(`${r.ok ? '✅' : '❌'} ${r.name}${r.ok || r.got === undefined ? '' : '  → ' + String(r.got).replace(/\s+/g, ' ').slice(0, 300)}`));
const fail = results.filter(r => !r.ok).length;
console.log(`\n${results.length - fail}/${results.length} 통과`);
process.exit(fail ? 1 : 0);
