// P10 E2E — 이용 통계(pro-2.6.0): ID가 없으면 꺼짐, 단계 이벤트, 개인정보 미전송, GA가 막혀도 앱 동작
// 실행: PW=/경로/playwright/index.mjs node tools/e2e/pro-p10.mjs
import fs from 'node:fs';
import path from 'node:path';
import { chromium, E2E } from './_env.mjs';

const results = [], check = (name, ok, got) => results.push({ name, ok: !!ok, got });
const src = fs.readFileSync(path.join(E2E.ROOT, 'assets/js/track.js'), 'utf8');
const idLine = /const GA_ID = '([^']*)'/;
check('측정 ID는 비었거나 올바른 형식', /^(G-[A-Z0-9]{8,12})?$/.test((src.match(idLine) || [])[1]));
const reg = JSON.parse(fs.readFileSync(path.join(E2E.ROOT, 'data/regions.json'), 'utf8'));
const school = reg.sido.flatMap(s => s.sigungu.flatMap(g => g.schools)).find(s => s.name.includes('개포고'));

const browser = await chromium.launch({});
async function open({ id = 'G-TEST123456', host = 'jrp.test', block = false, fresh = true, query = '', init } = {}) {
  const ctx = await browser.newContext({ fresh, viewport: { width: 375, height: 812 } }), ga = [], errs = [];
  if (init) await ctx.addInitScript(init);
  await ctx.route('**/track.js*', r => r.fulfill({ contentType: 'text/javascript', body: src.replace(idLine, `const GA_ID = '${id}'`).replace(/const HOST = '[^']*'/, `const HOST = '${host}'`) }));
  await ctx.route(/googletagmanager\.com|google-analytics\.com/, r => { ga.push(r.request().url()); return block ? r.abort() : r.fulfill({ contentType: 'text/javascript', body: '' }); });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(E2E.BASE + query, { waitUntil: 'networkidle' });
  return { ctx, page, ga, errs };
}
const sent = page => page.evaluate(() => (window.dataLayer || []).map(a => JSON.parse(JSON.stringify([...a]))));
const names = a => a.filter(x => x[0] === 'event').map(x => x[1] === 'page_view' ? 'view:' + x[2].screen : x[1] + (x[2].kind ? ':' + x[2].kind : ''));
/* 이름을 저장하고 로드맵을 만든다 — 시작 질문의 완료 함수와 같은 길 */
const answer = async page => {
  const pick = t => page.locator('#onb .ch', { hasText: t }).first().click();
  for (let i = 0; i < 14 && await page.locator('#onb').isVisible(); i++) {
    const title = await page.locator('#onbTitle').innerText();
    if (/만들고 있어요/.test(title)) { await page.locator('#onb').waitFor({ state: 'hidden' }); break; }
    const search = page.locator('#onb input[type="search"], #onb input[type="text"]').first();
    if (await page.locator('#onb .chk input').count()) { await search.fill('김비밀'); await page.locator('#onb .chk input').check(); await page.locator('#onb .onb-foot .btn').first().click(); }
    else if (/학교/.test(title) && await search.count()) { await search.fill(school.name); await pick(school.name); }
    else if (await page.locator('#onb .ch').count()) { const n = page.locator('#onb .ch'); await n.nth(/학년/.test(title) ? 1 : 0).click(); }
    else await page.locator('#onb .onb-foot .btn').first().click();
    await page.waitForTimeout(250);
    const next = page.locator('#onb .onb-foot .btn:not(.ghost):not(:disabled)');
    if (await page.locator('#onb').isVisible() && await page.locator('#onbTitle').innerText() === title && await next.count()) { await next.first().click(); await page.waitForTimeout(250); }
  }
};

{ const { ctx, page, ga, errs } = await open({ id: '' });
  check('ID가 비면 GA를 부르지 않는다', ga.length === 0 && (await sent(page)).length === 0);
  check('ID가 비면 안내문도 없다', !(await page.locator('#trackNote').evaluate(n => !n.hidden)));
  check('ID가 비어도 오류 0', !errs.length, errs); await ctx.close(); }
{ const { ctx, page, ga } = await open({ host: 'etooseciitsupport-hub.github.io' });
  check('운영 주소가 아니면 꺼진다', ga.length === 0 && (await sent(page)).length === 0); await ctx.close(); }
{ const { ctx, page, ga } = await open({ init: () => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }) });
  check('추적 거부 설정을 따른다', ga.length === 0 && (await sent(page)).length === 0); await ctx.close(); }
{ const { ctx, page, ga, errs } = await open({ query: '?utm_source=qr&utm_campaign=daechi&name=홍길동' });
  check('GA를 한 번 부른다', ga.length === 1, ga);
  check('첫 화면은 시작만 센다', names(await sent(page)).join() === 'roadmap_start:new', names(await sent(page)));
  await answer(page); await page.waitForTimeout(600);
  check('로드맵 완성', names(await sent(page)).join() === 'roadmap_start:new,roadmap_complete:new,view:home', names(await sent(page)));
  const saved = await page.evaluate(() => { const S = window.JinroHost.S; return { name: S.profile.studentName, key: S.profile.studentKey, school: S.school.name, major: S.major.name, program: S.program && S.program.name, subs: [...S.selected] }; });
  check('시험에 이름·학교가 실제로 들어갔다', saved.name === '김비밀' && saved.school && saved.subs.length, saved);
  await page.evaluate(() => { window.print = () => {}; });
  await page.locator('#steps button[data-go="inq"]').click(); await page.waitForTimeout(600);
  await page.locator('#steps button[data-step="report"]').click(); await page.waitForTimeout(600);
  await page.locator('#printBtn').click();
  const log = await sent(page);
  check('탐구·리포트·인쇄를 순서대로 센다', names(log).slice(3).join() === 'view:inq,view:report,report_print', names(log));
  const text = JSON.stringify(log), bad = [saved.name, saved.key, saved.school, saved.major, saved.program, school.schoolId, '홍길동', encodeURIComponent('홍길동'), ...saved.subs].filter(v => v && text.includes(v));
  check('개인정보·학교·학과·과목이 나가지 않는다', !bad.length, bad);
  const order = log.map(x => x[0]), cfg = log.find(x => x[0] === 'set')[1], consent = log.find(x => x[0] === 'consent')[2];
  check('설정(set)을 GA 시작보다 먼저 보낸다', order.indexOf('consent') < order.indexOf('js') && order.indexOf('set') < order.indexOf('js') && cfg.send_page_view === false, order.slice(0, 5));
  check('광고용 저장·전송을 막는다', ['ad_storage', 'ad_user_data', 'ad_personalization'].every(k => consent[k] === 'denied'), consent);
  check('주소에는 홍보 경로만 남는다', cfg.page_location === E2E.BASE + '?utm_source=qr&utm_campaign=daechi', cfg.page_location);
  check('광고 기능을 끈다', cfg.allow_google_signals === false && cfg.allow_ad_personalization_signals === false);
  check('꼬리말 안내가 보인다', await page.locator('#trackNote').isVisible());
  check('휴대폰 가로 넘침 없음', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator('#trackNote').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(E2E.SHOTS, 'p10-note.png') });
  check('오류 0', !errs.length, errs); await ctx.close(); }
{ const { ctx, page, errs } = await open({ block: true }); await answer(page);
  check('GA가 막혀도 로드맵이 나온다', await page.evaluate(() => !!window.JinroHost.S.school && window.JinroHost.S.step === 'home'));
  check('GA가 막혀도 오류 0', !errs.length, errs); await ctx.close(); }
await browser.close();
results.forEach(r => console.log((r.ok ? '✅ ' : '❌ ') + r.name + (r.ok ? '' : ' — ' + JSON.stringify(r.got))));
console.log(`${results.filter(r => r.ok).length}/${results.length}`);
process.exit(results.every(r => r.ok) ? 0 : 1);
