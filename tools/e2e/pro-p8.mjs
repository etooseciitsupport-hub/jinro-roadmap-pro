// P8 E2E — 전국 자료 가져오기(pro-2.4.0): 자료 규칙, 자료 상태 안내, 묶음 넘침·덜 채움, 학과 변경 되돌리기, 휴대폰 분석 표
// 실행: PW=/경로/playwright/index.mjs node tools/e2e/pro-p8.mjs
import fs from 'node:fs';
import path from 'node:path';
import { chromium, E2E } from './_env.mjs';

const results = [];
const check = (name, ok, got) => results.push({ name, ok: !!ok, got });
const read = p => JSON.parse(fs.readFileSync(path.join(E2E.ROOT, 'data', p), 'utf8'));
const all = read('regions.json').sido.flatMap(s => s.sigungu.flatMap(g => g.schools.map(x => ({ ...x, sido: s.name, sgg: g.name }))));
const docs = all.filter(s => s.auto).map(e => ({ e, d: read(e.path) }));

/* 1. 자료 규칙 */
{
  const bad = [];
  docs.forEach(({ e, d }) => {
    if (!d.importedFrom || d.provenance.curriculum.confidence !== '자동 정리') bad.push(e.name + ' 출처 표시');
    if (/2015/.test(d.tracks.map(t => t.label).join())) bad.push(e.name + ' 2015 표');
    d.tracks.forEach(t => {
      if (!t.pickInfo) bad.push(e.name + ' pickInfo');
      t.phases.forEach(p => {
        const n = p.options.map(o => o.subject);
        if (new Set(n).size !== n.length) bad.push(`${e.name} ${p.label} 중복`);
        if (!p.open && !(p.requiredPickCount >= 1 && p.requiredPickCount <= n.length)) bad.push(`${e.name} ${p.label} 택${p.requiredPickCount}/${n.length}`);
        if (p.open && p.requiredPickCount) bad.push(`${e.name} ${p.label} 모르는 수를 적음`);
      });
      for (const g of [2, 3]) if (t.pickInfo[g] === 'full' && !t.phases.some(p => p.grade === g && p.requiredPickCount)) bad.push(`${e.name} ${g}학년 full 인데 묶음 없음`);
    });
  });
  check('가져온 학교 900곳 이상', docs.length >= 900, docs.length);
  check('시도 16곳', new Set(all.map(s => s.sido)).size === 16, [...new Set(all.map(s => s.sido))]);
  check('같은 시도에 이름이 겹치는 학교가 같은 시군구에 없다', new Set(all.map(s => s.sido + s.sgg + s.name)).size === all.length, all.length);
  check('가져온 자료 규칙', !bad.length, bad.slice(0, 10));
}

const browser = await chromium.launch({});
async function open(opt) {
  const ctx = await browser.newContext(opt), page = await ctx.newPage(), errs = [];
  page.setDefaultTimeout(8000);
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(E2E.BASE, { waitUntil: 'networkidle' });
  return { ctx, page, errs };
}
/* 질문형 시작으로 로드맵 만들기 */
async function make(page, name, where, prog, grade = '2학년부터') {
  await page.click('#onb .btn:has-text("시작하기")');
  await page.click(`#onb .ch:has-text("${grade}")`);
  await page.fill('#onb input[type=search]', name);
  await page.locator('#onb .ch', { hasText: where }).filter({ hasText: name }).first().click();
  await page.waitForTimeout(250);
  if (await page.locator('#onbTitle', { hasText: '어떤 과정' }).count()) await page.locator('#onb .ch').first().click();
  await page.fill('#onb input[type=search]', prog);
  await page.locator('#onb .ch', { hasText: prog }).first().click();
  if (await page.locator('#onb .onb-pool').count()) { const b = page.locator('#onb .onb-pool button'); for (let i = 0; i < 4; i++) await b.nth(i).click(); await page.click('#onb .onb-foot .btn'); }
  await page.locator('#onb button', { hasText: '이름 없이' }).click();
  await page.waitForFunction(() => document.querySelector('#onb').hidden);
}
const PHONE = { viewport: { width: 375, height: 812 }, fresh: true };
const goPick = p => p.evaluate(() => { window.JinroHost.go('design'); });
const st = { full: null, none: null, partial: null };
for (const k in st) st[k] = docs.find(({ d }) => d.tracks[0].pickInfo['2'] === k && d.tracks[0].pickInfo['3'] === k && d.subjectAchievement);

/* 2. 자료 상태별 안내 */
for (const [k, want] of [['full', /대조하지 않았습니다/], ['none', /몇 과목을 고르는지 확인하지 못해/], ['partial', /읽지 못한 선택 묶음/]]) {
  const { ctx, page, errs } = await open(PHONE), { e } = st[k];
  await make(page, e.name, e.sgg, '컴퓨터');
  check(`[${k}] ${e.name} 홈에 자료 안내`, want.test(await page.locator('#homeData').innerText()), await page.locator('#homeData').innerText());
  const meter = await page.locator('#homeMeter').innerText();
  check(`[${k}] 홈 숫자에 null·NaN 없음`, !/null|NaN|undefined/.test((await page.locator('#homeGrid').innerText()) + meter), meter);
  await goPick(page);
  check(`[${k}] 과목 화면에도 안내`, want.test(await page.locator('#builder .data-note:not(.rules)').innerText()));
  check(`[${k}] 가로 넘침 없음`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: `${E2E.SHOTS}/p8-${k}.png` });
  check(`[${k}] 콘솔 오류 0`, !errs.length, errs.slice(0, 3));
  await ctx.close();
}

/* 3. 넘침 안내 · 덜 채운 곳 이동 · 학과 변경 되돌리기 · 휴대폰 표 (직접 대조한 학교로) */
{
  const { ctx, page, errs } = await open(PHONE);
  await make(page, '원묵고', '중랑구', '컴퓨터'); await goPick(page);
  check('직접 정리한 학교에는 자동 정리 안내가 없다', !(await page.locator('#builder .data-note:not(.rules)').count()));
  const lack = await page.locator('#builder .pool-group.lack').count();
  check('덜 채운 묶음 단추에 수가 맞다', !lack || (await page.locator('.lack-bar').innerText()).includes(`${lack}곳`), lack);
  if (lack) {
    await page.click('.lack-bar'); await page.waitForTimeout(900);
    const y = await page.evaluate(() => document.querySelector('#builder .pool-group.lack').getBoundingClientRect().top);
    check('누르면 덜 채운 묶음이 화면에 들어온다', y >= 0 && y < 400, y);
  }
  const stuck = await page.evaluate(() => [...document.querySelectorAll('#builder .pool-group.lack')].filter(g => {
    const less = Number((g.querySelector('.rule').textContent.match(/(\d+)과목 남음/) || [])[1] || 0);
    const vis = [...g.querySelectorAll('.opt:not(.sel)')].filter(o => o.offsetParent).length; return vis < less; }).length);
  check('펼치지 않아도 채울 수 있는 만큼 과목이 보인다', stuck === 0, stuck);
  const g = page.locator('#builder .pool-group').filter({ has: page.locator('.rule', { hasText: '/' }) }).first();
  const label = await g.locator('.gh span').first().innerText();
  for (let i = 0; i < 12 && !(await page.locator('.pool-group.over').count()); i++) {
    const o = page.locator('#builder .pool-group', { hasText: label }).first().locator('.opt:not(.sel):visible').first();
    if (!(await o.count())) break; await o.click({ position: { x: 12, y: 12 } });
  }
  check('묶음을 넘기면 빨간 안내', await page.locator('.pool-group.over .over-msg').count() === 1, await page.locator('.pool-group.over').count());
  check('아래 막대에도 넘침 표시', /넘음/.test(await page.locator('#pickCount').innerText()), await page.locator('#pickCount').innerText());
  await page.locator('.pool-group.over').first().scrollIntoViewIfNeeded(); await page.screenshot({ path: `${E2E.SHOTS}/p8-over.png` });
  const chosen = () => page.evaluate(() => [...window.JinroHost.S.selected].sort());
  const before = await chosen();
  await page.evaluate(() => window.JinroHost.go('major'));
  await page.evaluate(() => { const S = window.JinroHost.S; window.__p = S.program.programId; });
  const card = page.locator('#progGrid .progcard:not(.on):not(.soon)');
  check('학과 카드 찾기', await card.count() > 0, await page.locator('#p-major').innerHTML().then(h => h.slice(0, 1500)));
  if (await card.count()) {
    await card.last().click(); await page.waitForTimeout(400);
    const mid = await chosen(); await goPick(page);
    check('학과를 바꾸면 되돌리기 막대가 나온다', await page.locator('.undo-bar').count() === 1);
    await page.screenshot({ path: `${E2E.SHOTS}/p8-undo.png` });
    await page.click('.undo-bar .btn:has-text("되돌리기")');
    const after = await chosen();
    check('되돌리면 전에 고른 과목이 그대로', JSON.stringify(after) === JSON.stringify(before) && JSON.stringify(mid) !== JSON.stringify(before), { before, mid, after });
    check('되돌린 뒤 막대가 사라진다', await page.locator('.undo-bar').count() === 0);
  }
  await page.evaluate(() => window.JinroHost.go('report')); await page.waitForTimeout(900);
  const cell = () => page.evaluate(() => { const v = [...document.querySelectorAll('.snu-dtbl td')].filter(x => x.offsetParent && x.textContent.trim().length > 8); return { n: v.length, min: Math.min(...v.map(x => Math.round(x.getBoundingClientRect().width))), 화면수: +(document.documentElement.scrollHeight / innerHeight).toFixed(1), 넘침: document.documentElement.scrollWidth - innerWidth }; });
  if (!(await page.locator('.snu-dtbl').count())) { const b = page.locator('#p-report button', { hasText: /리포트/ }).first(); if (await b.count()) await b.click(); await page.waitForTimeout(1200); }
  const rc = await cell(); check('리포트 분석 표 칸이 충분히 넓다', rc.n > 0 && rc.min >= 180 && rc.넘침 <= 0, rc);
  await page.locator('.snu-dtbl').first().scrollIntoViewIfNeeded(); await page.screenshot({ path: `${E2E.SHOTS}/p8-snu.png` });
  await page.evaluate(() => window.JinroHost.go('snu')); await page.waitForTimeout(900);
  const sc = await cell(); check('서울대 분석 화면 표도 넓다', sc.n > 0 && sc.min >= 180 && sc.넘침 <= 0, sc);
  check('콘솔 오류 0', !errs.length, errs.slice(0, 3));
  await ctx.close();
}

/* 3-2. 일부뿐인 자료로 '불리·미개설'이라고 단정하지 않는다 */
{
  const { ctx, page, errs } = await open({ viewport: { width: 1280, height: 900 } });
  const part = docs.find(x => x.d.tracks[0].partialTable && x.d.metrics).e.path, hana = all.find(x => x.name === '하나고등학교').path, rule = docs.find(x => x.d.tracks[0].rules);
  const see = p => page.evaluate(async path => {
    const H = window.JinroHost, pr = H.S.programIndex.programs.find(x => x.name === '컴퓨터공학과'), doc = await (await fetch('data/' + path)).json();
    await H.loadProfile(Object.assign(Store.blank('z'), { entryGrade: 2, schoolPath: path, trackId: doc.tracks[0].trackId, majorId: pr.majorId, programId: pr.programId }), false);
    await window.SnuAnalysis.ensure(); H.renderBuilder(); H.renderHome();
    const it = window.SnuAnalysis.diagnose(H.S).items, f = k => { const o = it.find(x => x.item.includes(k)); return o && { level: o.level, value: o.value }; };
    return { op: f('운영 과목 폭'), ex: f('탐구 교과 폭'), route: f('전형 통로'), miss: document.querySelector('#homeMiss').textContent, rules: document.querySelectorAll('#builder .rules li').length };
  }, p);
  const a = await see(part), b = await see(hana), c = await see(rule.e.path);
  check('1학기 성적만 있으면 운영 과목 수를 판정하지 않는다', a.op.level === 'none' && a.op.value === null, a);
  check('과목표가 일부면 탐구 교과 폭을 판정하지 않는다', a.ex.level === 'none', a.ex);
  check('과목표가 일부면 "없는 과목"이라 하지 않는다', !a.miss.includes('우리 학교에 없는'), a.miss);
  check('자율고는 지역균형 가능 여부를 단정하지 않는다', b.route.level === 'none', b.route);
  check('학교 선택 규칙이 과목 화면에 보인다', c.rules === rule.d.tracks[0].rules.length, c.rules);
  check('콘솔 오류 0 (판정)', !errs.length, errs.slice(0, 3));
  await ctx.close();
}

/* 4. 가져온 학교 전부 열어 보기 — 학교마다 2·3학년 준비를 번갈아, 학과 네 가지로 */
async function sweep(part, of) {
  const { ctx, page, errs } = await open({ viewport: { width: 1280, height: 900 } });
  const r = await page.evaluate(async list => {
    const H = window.JinroHost, out = [], progs = ['컴퓨터공학과', '경영학과', '의예과', '국어국문학과'].map(n => H.S.programIndex.programs.find(x => x.name === n)).filter(Boolean);
    for (const [i, e] of list.entries()) {
      const g = i % 2 ? 3 : 2, pr = progs[(i >> 1) % progs.length], doc = await (await fetch('data/' + e.path)).json(), t = H.tracksFor(doc, g)[0];
      await H.loadProfile(Object.assign(Store.blank('t' + i), { entryGrade: g, schoolPath: e.path, trackId: t.trackId, majorId: pr.majorId, programId: pr.programId }), false);
      H.autoSelect(); H.renderBuilder(); H.renderHome();
      const txt = document.querySelector('#homeMeter').textContent + document.querySelector('#homeGrid').textContent + document.querySelector('#builder').textContent;
      out.push({ n: `${e.sido} ${e.name}`, g, type: e.type, over: document.querySelectorAll('#builder .pool-group.over').length, bad: /null|NaN|undefined/.test(txt), picked: H.S.selected.size, note: (document.querySelector('#builder .data-note:not(.rules)') || {}).textContent || '', lack: (e.lack || []).includes(g),
        none: g === 3 ? t.pickInfo[3] === 'none' : t.pickInfo[2] === 'none' });
      Store.remove('t' + i);
    }
    return out;
  }, docs.map(x => x.e).filter((_, i) => i % of === part));
  await ctx.close(); return { r, errs };
}
{
  const parts = await Promise.all([0, 1, 2, 3].map(i => sweep(i, 4))), r = parts.flatMap(x => x.r), errs = parts.flatMap(x => x.errs);
  check('가져온 학교 전부 열림', r.length === docs.length, r.length);
  check('추천이 묶음 상한을 넘지 않는다', !r.some(x => x.over), r.filter(x => x.over).slice(0, 5));
  check('빈 값 글자가 보이지 않는다', !r.some(x => x.bad), r.filter(x => x.bad).slice(0, 5));
  check('모두 자료 안내가 붙는다', r.every(x => x.note), r.filter(x => !x.note).slice(0, 5));
  const zero = r.filter(x => !x.picked); console.log('참고 — 추천이 0과목인 학교', zero.length, zero.map(x => `${x.n}(${x.type})${x.g}`).slice(0, 30));
  const big = r.filter(x => x.none).map(x => x.picked).sort((a, b) => a - b); console.log('참고 — 고를 수를 모르는 학교에서 담긴 과목 수 중앙/최대', big[big.length >> 1], big.at(-1));
  const lost = zero.filter(x => x.type === '일반고' && !x.lack);
  check('일반고에서 추천이 없으면 과목표 부족이 표시된 곳이다', lost.length <= 3, lost);
  check('과목표가 부족한 학교는 그렇다고 알린다', r.filter(x => x.lack).every(x => /확인하지 못해 추천|일부만 확인/.test(x.note)), r.filter(x => x.lack && !/확인하지 못해 추천|일부만 확인/.test(x.note)).slice(0, 5));
  check('콘솔 오류 0 (전체)', !errs.length, errs.slice(0, 3));
}
await browser.close();
results.forEach(r => console.log((r.ok ? '✅ ' : '❌ ') + r.name + (r.ok ? '' : ' → ' + JSON.stringify(r.got))));
console.log(`${results.filter(r => r.ok).length}/${results.length}`);
process.exit(results.every(r => r.ok) ? 0 : 1);
