// P2 E2E — 내 로드맵 홈(학년 타임라인)·설계 하위 탭·알림 1개+기록·테마 자동·모바일 하단 단계·이어하기 → 홈 을 확인한다
// 실행: PW=/경로/playwright/index.mjs node tools/e2e/pro-p2.mjs
import fs from 'node:fs';
import { chromium, E2E } from './_env.mjs';

const results = [];
const check = (name, ok, got) => results.push({ name, ok: !!ok, got });
const browser = await chromium.launch({});

async function flow(page) {
  await page.goto(E2E.BASE, { waitUntil: 'networkidle' }); await page.waitForTimeout(500);
  await page.check('#nameConsent'); await page.fill('#nameInput', '테스트-p2');
  await page.click('#toSchool'); await page.waitForTimeout(300);
  await page.fill('#schoolSearch', '경기고'); await page.waitForTimeout(400);
  await page.click('#acList button'); await page.waitForTimeout(700);
  if (await page.locator('#navMore').isVisible()) { await page.click('#navMore'); await page.waitForTimeout(300); }
  await page.click('#steps button[data-step="major"]'); await page.waitForTimeout(300);
  await page.click('#fields .field[data-id="eng"]'); await page.waitForTimeout(500);
  await page.click('#progGrid .progcard:not(.soon)'); await page.waitForTimeout(400);
  await page.click('#steps button[data-step="design"]'); await page.waitForTimeout(400);
  await page.click('#applyRec'); await page.waitForTimeout(300);
}

/* ---------- 데스크톱 ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 }, colorScheme: 'light' });
  const page = await ctx.newPage(); const errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(E2E.BASE, { waitUntil: 'networkidle' }); await page.waitForTimeout(400);
  check('테마 기본값 자동 — 기기 라이트면 라이트', (await page.evaluate(() => document.body.className)) === 'light');
  check('홈 탭은 학교 고르기 전 잠김', await page.locator('#steps button[data-step="home"]').isDisabled());

  await flow(page);
  await page.evaluate(() => document.querySelector('#saveBtn').click()); await page.waitForTimeout(200);   // 안내를 하나 더 낸다
  const visibleNotices = await page.locator('#banners .banner:not(.err)').count();
  check('안내 배너는 최신 1개만 보임', visibleNotices <= 1, visibleNotices);
  const bell = Number(await page.locator('#bellCount').innerText());
  check('지나간 안내는 알림 기록에 남음', bell >= 2, bell);
  await page.click('#bellBtn');
  check('알림 기록 열림·목록 표시', await page.locator('#bellPanel').isVisible() && (await page.locator('#bellList li').count()) === bell);
  await page.click('#bellBtn');

  check('설계 화면은 과목 고르기 탭부터', await page.locator('#panePick').isVisible() && !(await page.locator('#paneInq').isVisible()));
  await page.click('#genDesign'); await page.waitForTimeout(500);
  check('탐구 설계 만들기 → 탐구 탭으로 전환', await page.locator('#paneInq').isVisible() && !(await page.locator('#panePick').isVisible()));
  const inq = await page.locator('#designOut .inq[data-sub]').count();
  check('탐구 카드에 과목 표시(data-sub)', inq > 0, inq);

  await page.click('#steps button[data-step="home"]'); await page.waitForTimeout(400);
  const cols = await page.locator('#homeGrid .hcol').count();
  const phases = await page.evaluate(() => document.querySelectorAll('#builder .pool-group').length);
  check('홈 열 = 편제 구간 수 (2학년·3학년)', cols === 2, cols + ' / builder ' + phases);
  const homeSubs = await page.locator('#homeGrid .hs b').allInnerTexts();
  const selSubs = await page.locator('#selList span').allInnerTexts();
  check('홈 과목 = 고른 과목', homeSubs.length > 0 && homeSubs.length >= selSubs.length - 1, homeSubs.length + ' vs ' + selSubs.length);
  const topicLines = await page.locator('#homeGrid .ht').count();
  check('홈에 탐구 주제 표시 (= 탐구 카드 수)', topicLines === inq, topicLines + ' vs ' + inq);
  check('홈에 학기 칸 없음 (학년 단위)', !(await page.locator('#homeGrid h3').allInnerTexts()).some(t => /학기/.test(t)));
  check('홈 제목 = 학과', (await page.locator('#homeTitle').innerText()).includes('공학'));
  check('진행 상황 ✓ 학교', (await page.locator('#homeProg li.done').first().innerText()).includes('학교'));
  const more = page.locator('#homeGrid .more').first();
  if (await more.count()) {
    await more.click(); await page.waitForTimeout(300);
    check('＋ 더 고르기 → 설계 과목 탭', await page.locator('#p-design').isVisible() && await page.locator('#panePick').isVisible());
  } else check('＋ 더 고르기 (모두 골라 버튼 없음)', true);
  check('데스크톱 가로 넘침 0', !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));

  /* 이어하기 → 홈 */
  await page.click('#steps button[data-step="report"]'); await page.waitForTimeout(400);
  await page.click('#saveBtn'); await page.waitForTimeout(200);
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(600);
  await page.selectOption('#profileSel', '테스트-p2'); await page.click('#loadBtn'); await page.waitForTimeout(1500);
  check('이어하기 → 내 로드맵 홈', await page.locator('#p-home').isVisible());
  check('이어하기 후 홈 과목 유지', (await page.locator('#homeGrid .hs b').count()) === homeSubs.length);

  /* 버전 */
  const html = fs.readFileSync(E2E.ROOT + '/index.html', 'utf8');
  const ver = await page.evaluate(() => Core.VERSION);
  check('VERSION = index.html ?v=', (html.match(/\?v=([\w.-]+)/g) || []).every(m => m === '?v=' + ver), ver);
  check('데스크톱 콘솔 오류 0', !errs.length, errs.join(' | '));
  await ctx.close();
}

/* ---------- 다크 기기 ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 }, colorScheme: 'dark' });
  const page = await ctx.newPage();
  await page.goto(E2E.BASE, { waitUntil: 'networkidle' }); await page.waitForTimeout(300);
  check('테마 자동 — 기기 다크면 다크', (await page.evaluate(() => document.body.className)) === '');
  await ctx.close();
}

/* ---------- 모바일 375 ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await flow(page);
  await page.click('#genDesign'); await page.waitForTimeout(500);
  const over = {};
  for (const st of ['home', 'start', 'school', 'record', 'major', 'design', 'report', 'snu']) {
    /* 휴대폰에서는 자주 쓰지 않는 화면이 [더보기] 시트 안에 있다 */
    if (['start', 'school', 'record', 'major', 'snu'].includes(st)) { await page.click('#navMore'); await page.waitForTimeout(300); }
    await page.click(`#steps button[data-step="${st}"]`); await page.waitForTimeout(st === 'snu' || st === 'report' ? 900 : 300);
    over[st] = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  }
  check('375px 모든 화면 가로 넘침 0', !Object.values(over).some(Boolean), JSON.stringify(over));
  const nav = await page.locator('#steps').boundingBox();
  check('단계 버튼 = 화면 아래 한 줄', nav && nav.height < 80 && nav.y + nav.height >= 800, JSON.stringify(nav));
  const bh = await page.evaluate(() => Math.round(document.querySelector('#banners').getBoundingClientRect().height));
  check('고정 배너 높이 ≤ 화면 25%', bh <= 812 * 0.25, bh);
  await page.click('#steps button[data-step="home"]'); await page.waitForTimeout(300);
  const visCols = await page.locator('#homeGrid .hcol').evaluateAll(ns => ns.filter(n => n.offsetParent).length);
  check('모바일 홈 = 한 번에 한 학년', visCols === 1, visCols);
  await page.click('#homeTabs button:nth-child(2)'); await page.waitForTimeout(200);
  check('학년 탭 전환', (await page.locator('#homeGrid .hcol.on h3').innerText()).includes('3학년'));
  const small = await page.evaluate(() => [...document.querySelectorAll('#p-home button, #steps button, #designTabs button')]
    .filter(b => b.offsetParent && b.getBoundingClientRect().height < 40).length);
  check('홈·단계·하위 탭 버튼 높이 40px 이상', small === 0, small);
  check('모바일 페이지 오류 0', !errs.length, errs.join(' | '));
  await ctx.close();
}

await browser.close();
const w = Math.max(...results.map(r => r.name.length));
results.forEach(r => console.log(`${r.ok ? '✅' : '❌'} ${r.name.padEnd(w)}${r.ok || r.got === undefined ? '' : '  → ' + String(r.got).slice(0, 200)}`));
const fail = results.filter(r => !r.ok).length;
console.log(`\n${results.length - fail}/${results.length} 통과`);
process.exit(fail ? 1 : 0);
