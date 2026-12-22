// P1 UX 진단 — 7단계 화면을 데스크톱(1300)·모바일(375)로 전수 캡처하고 단계별 수치(길이·가로 넘침·작은 터치 영역·조작 요소 수)를 잰다
// 실행: PW=/경로/playwright/index.mjs SHOTS=docs/p1-ux/shots node tools/e2e/ux-capture.mjs
import fs from 'node:fs';
import { chromium, E2E } from './_env.mjs';

const SAMPLE = `성명: 홍길동\n학번: 20240101\n창의적 체험활동상황\n동아리활동: 물리탐구반에서 포물선 운동 실험을 설계하고 보고서를 작성함.\n진로활동: 반도체 공정에 관한 진로 특강을 듣고 소자 구조를 조사함.\n교과학습발달상황 세부능력 및 특기사항\n「물리학」 역학적 에너지 보존을 검증하는 실험을 직접 설계하고, 마찰에 의한 오차의 원인을 고찰함.\n「화학」 산-염기 적정으로 식초의 아세트산 농도를 정량하고 표시값과 비교 분석함.\n행동특성 및 종합의견\n성실하고 책임감이 강함.`;

const VIEWS = [{ key: 'd', width: 1300, height: 900 }, { key: 'm', width: 375, height: 812 }];
const browser = await chromium.launch({});
const report = {};

/* 현재 보이는 단계의 수치 */
const measure = page => page.evaluate(() => {
  const vw = innerWidth;
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !el.closest('[hidden]'); };
  const wide = [...document.querySelectorAll('body *')].filter(el => vis(el) && el.getBoundingClientRect().right > vw + 1)
    .filter(el => !el.parentElement || el.parentElement.getBoundingClientRect().right <= vw + 1)
    .slice(0, 6).map(el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''));
  const ctrls = [...document.querySelectorAll('button, a[href], input, select, textarea, [role=button], label.opt, .opt, .field, .progcard')].filter(vis);
  const small = ctrls.filter(el => { const r = el.getBoundingClientRect(); return r.height < 32 || r.width < 32; });
  return {
    pageHeight: document.documentElement.scrollHeight,
    screens: +(document.documentElement.scrollHeight / innerHeight).toFixed(1),
    hOverflow: document.documentElement.scrollWidth > vw,
    wideElements: wide,
    controls: ctrls.length,
    smallTargets: small.length,
    textChars: (document.querySelector('.panel:not([hidden])') || document.body).innerText.length,
    banners: document.querySelectorAll('#banners > *').length,
    bannerHeight: Math.round(document.querySelector('#banners')?.getBoundingClientRect().height || 0),
  };
});

for (const v of VIEWS) {
  const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push(e.message));
  const shot = async name => {
    await page.screenshot({ path: `${E2E.SHOTS}/${v.key}-${name}.png`, fullPage: true });
    report[`${v.key}-${name}`] = await measure(page);
  };
  const go = async step => {
    if (v.width < 900 && ['start', 'school', 'record', 'major', 'snu'].includes(step)) { await page.click('#navMore'); await page.waitForTimeout(300); }
    await page.click(`#steps button[data-step="${step}"]`); await page.waitForTimeout(400); };

  await page.goto(E2E.BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await shot('1-start');
  await page.check('#nameConsent');
  await page.fill('#nameInput', '테스트-ux');
  await page.click('#toSchool'); await page.waitForTimeout(300);
  await page.fill('#schoolSearch', '경기고'); await page.waitForTimeout(400);
  await page.click('#acList button'); await page.waitForTimeout(700);
  await shot('2-school');
  await go('record');
  await page.check('#cAgree'); await page.check('#cGuardian');
  await page.click('#consentBtn'); await page.waitForTimeout(200);
  await page.fill('#recText', SAMPLE);
  await page.click('#analyzeBtn'); await page.waitForTimeout(800);
  await shot('3-record');
  await go('major');
  await page.click('#fields .field[data-id="eng"]'); await page.waitForTimeout(500);
  await page.click('#progGrid .progcard:not(.soon)'); await page.waitForTimeout(400);
  await shot('4-major');
  await go('design');
  await page.click('#applyRec'); await page.waitForTimeout(300);
  await page.click('#genDesign'); await page.waitForTimeout(500);
  await shot('5-design');
  if (await page.locator('#steps button[data-step="home"]').count()) { await go('home'); await shot('0-home'); }   // PRO 1.1~
  await go('report'); await page.waitForTimeout(300);
  await shot('6-report');
  await go('snu'); await page.waitForTimeout(800);
  await shot('7-snu');
  report[`${v.key}-errors`] = errs;
  await ctx.close();
}
await browser.close();

/* 테마는 직접 고르는 버튼(다크·그레이·라이트)만 있다 — 기기 설정(prefers-color-scheme)을 따르는지 */
const css = fs.readFileSync(E2E.ROOT + '/assets/css/app.css', 'utf8');
report.themeFollowsOS = /prefers-color-scheme/.test(css + fs.readFileSync(E2E.ROOT + '/assets/js/app.js', 'utf8'));   // 1.1~ 'auto' 는 app.js
console.log(JSON.stringify(report, null, 1));
