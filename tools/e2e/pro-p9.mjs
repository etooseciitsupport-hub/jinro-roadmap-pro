// P9 E2E — 고급·심화 과목(pro-2.5.0): 추천·이수 경로 판정, 담기·빼기, 전용 탐구 주제, 리포트, 전국 학교 전수 확인
// 실행: PW=/경로/playwright/index.mjs node tools/e2e/pro-p9.mjs
import fs from 'node:fs';
import path from 'node:path';
import { chromium, E2E } from './_env.mjs';

const results = [];
const check = (name, ok, got) => results.push({ name, ok: !!ok, got });
const read = p => JSON.parse(fs.readFileSync(path.join(E2E.ROOT, 'data', p), 'utf8'));
const norm = x => x.replace(/\[[^\]]*\]|\([^)]*\)|[★☆*]/g, '').replace(/\s/g, '');
const all = read('regions.json').sido.flatMap(s => s.sigungu.flatMap(g => g.schools.map(x => ({ ...x, sido: s.name }))));
const docs = all.map(e => ({ e, d: read(e.path) }));
const adv = read('advanced.json'), progs = read('programs/index.json').programs;

/* 시험할 학교 — 자료에서 조건에 맞는 곳을 찾는다 (앱의 판정 함수와 따로 계산) */
const facts = ({ d }) => { const t = d.tracks[0], o = t.phases.flatMap(p => p.options.map(x => ({ g: p.grade, n: norm(x.subject), raw: x.subject })));
  const g3 = o.some(x => x.g !== 2), pi = (t.pickInfo || {})[3];
  return { one: d.tracks.length === 1 && t.curriculum !== '2015', lack: !!t.partialTable || !g3 || ['miss', 'thin'].includes(pi), phys: o.find(x => x.n === '고급물리학'),
    ran: ((d.subjectAchievement || {}).rows || []).some(r => /^고급물리학/.test(norm(r.subject))), core: ['미적분Ⅱ', '물리학'].every(n => o.some(x => x.n === n)) }; };
const pool = docs.map(x => ({ ...x, f: facts(x) })).filter(x => x.f.one && x.e.type === '일반고');
const none = pool.find(x => !x.f.lack && !x.f.phys && !x.f.ran && x.f.core && adv.regions[x.e.sido].length);
const has = pool.find(x => x.f.phys && x.f.phys.g === 3 && x.f.phys.raw === '고급 물리학' && x.f.core);
const lack = pool.find(x => x.f.lack && !x.f.phys && !x.f.ran);
const daejeon = pool.find(x => x.e.sido === '대전광역시');

const browser = await chromium.launch({});
async function open(opt) {
  const ctx = await browser.newContext(opt), page = await ctx.newPage(), errs = [];
  page.setDefaultTimeout(8000);
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(E2E.BASE, { waitUntil: 'networkidle' });
  return { ctx, page, errs };
}
const PHONE = { viewport: { width: 375, height: 812 } }, PC = { viewport: { width: 1280, height: 900 } };
const load = (page, x, prog, grade = 2, major) => page.evaluate(async ([p, pr, g]) => {
  const H = window.JinroHost;
  await H.loadProfile(Object.assign(Store.blank('p9'), { entryGrade: g, schoolPath: p, majorId: pr.majorId, programId: pr.programId || null }), false);
  H.autoSelect(); H.renderBuilder(); H.renderDesign(); H.go('design');
}, [x.e.path, major ? { majorId: major } : progs.find(p => p.name === prog), grade]);
const card = (page, n) => page.locator(`#advRec .advcard[data-adv="${n}"]`);
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

/* 1. 학교에 없는 과목: 공동교육과정으로 담고 빼기 (휴대폰) */
{
  const { ctx, page, errs } = await open(PHONE);
  await load(page, none, '기계공학과');
  const c = card(page, '고급 물리학'), txt = await c.innerText();
  check(`[${none.e.name}] 공동교육과정 추천`, /공동교육과정 추천/.test(txt) && /먼저 들을 과목|배우는 내용/.test(txt), txt);
  check('시·도 신청 누리집', (await page.locator('.advguide a').first().getAttribute('href')) === adv.regions[none.e.sido][0].url);
  check('추천을 자동으로 담지 않는다', !(await page.evaluate(() => JinroHost.S.manual.length)));
  await c.locator('summary').click();
  check('펼치면 단원 3개 이상', await c.locator('.advunits li').count() >= 3);
  await c.locator('.btn').click();
  const S1 = await page.evaluate(() => ({ m: JinroHost.S.manual, s: [...JinroHost.S.selected] }));
  check('담기 — 직접 추가 과목으로 들어간다', S1.m.join() === '고급 물리학' && S1.s.includes('고급 물리학'), S1);
  check('담은 뒤 단추에 초점이 남고 카드는 펼쳐진 채', await page.evaluate(() => document.activeElement.closest('.advcard')?.dataset.adv === '고급 물리학' && document.activeElement.closest('.advcard').querySelector('details').open));
  check('권장 밖 과목으로 부르지 않는다', !(await page.locator('#redesignBox').textContent()).includes('권장 목록 밖 선택: 고급 물리학'));
  check('휴대폰 가로 넘침 없음', await noOverflow(page));
  await c.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${E2E.SHOTS}/p9-phone.png` });
  await page.click('#genDesign');
  const inq = page.locator('#designOut .inq[data-sub="고급 물리학"]');
  check('전용 탐구 주제와 성취기준', /12고물/.test(await inq.textContent()), await inq.textContent());
  const n = adv.subjects.find(s => s.name === '고급 물리학').topics.length, seen = new Set();
  for (let i = 0; i < n; i++) { seen.add(await inq.locator('h4').innerText()); await inq.locator('.regen').click(); }
  check('다른 주제를 눌러도 전용 주제 안에서 돈다', seen.size === n && /12고물/.test(await inq.textContent()), [...seen]);
  await page.evaluate(() => JinroHost.go('report'));
  const rep = await page.locator('#report').innerText();
  check('리포트 이수 계획', /고급·심화 과목 이수 계획/.test(rep) && /고급 물리학[^\n]*[\s\S]{0,120}공동교육과정 추천\s*담음/.test(rep), rep.slice(rep.indexOf('이수 계획'), rep.indexOf('이수 계획') + 300));
  check('리포트 탐구 설계에 담은 과목', new RegExp('고급 물리학 — ').test(rep));
  check('리포트 가로 넘침 없음', await noOverflow(page));
  /* 저장 후 다시 열기 */
  await page.evaluate(async () => { await JinroHost.loadProfile(Store.get('p9'), false); JinroHost.go('design'); });
  check('다시 열어도 담은 상태', (await card(page, '고급 물리학').locator('.btn').innerText()) === '빼기');
  /* 로드맵의 상세 시트에서 빼면 직접 추가 목록에서도 빠진다 */
  await page.evaluate(() => { JinroHost.renderDesign(); JinroHost.go('home'); });
  await page.locator('#homeTabs button', { hasText: '직접 추가' }).click();
  await page.locator('#homeGrid li[data-sub="고급 물리학"]').click();
  check('상세 시트에 배우는 내용', /이 과목에서 배우는 내용/.test(await page.locator('#sheet').innerText()));
  await page.locator('#sheet .btn', { hasText: '로드맵에서 빼기' }).click(); await page.waitForTimeout(300);
  check('시트에서 빼면 직접 추가 칸도 사라진다', !(await page.evaluate(() => JinroHost.S.manual.length)) && !(await page.locator('#homeTabs button', { hasText: '직접 추가' }).count()));
  /* 붙여 쓴 이름으로 직접 추가해도 같은 과목으로 본다 */
  await page.evaluate(() => JinroHost.go('design'));
  await page.fill('#manualSub', '고급물리학'); await page.click('#addManual');
  check('직접 적은 이름도 담음으로 표시', (await card(page, '고급 물리학').locator('.btn').innerText()) === '빼기');
  await card(page, '고급 물리학').locator('.btn').click();
  check('빼기', await page.evaluate(() => !JinroHost.S.manual.length && ![...JinroHost.S.selected].some(x => /고급 ?물리학/.test(x))));
  check('콘솔 오류 0', !errs.length, errs.slice(0, 3)); await ctx.close();
}

/* 2. 학교에 있는 과목 · 과목표가 부족한 학교 · 누리집이 없는 시도 (PC) */
{
  const { ctx, page, errs } = await open(PC);
  await load(page, has, '기계공학과', 3);
  const c = card(page, '고급 물리학');
  check(`[${has.e.name}] 학교에 있음`, /우리 학교에 있음/.test(await c.innerText()), await c.innerText());
  if (await c.locator('.btn').innerText() === '빼기') await c.locator('.btn').click();
  await c.locator('.btn').click();
  check('학교 과목은 직접 추가로 넣지 않는다', await page.evaluate(() => JinroHost.S.selected.has('고급 물리학') && !JinroHost.S.manual.length));
  await page.screenshot({ path: `${E2E.SHOTS}/p9-pc.png`, fullPage: true });
  await page.evaluate(() => JinroHost.go('school'));
  check('학교 화면 고급 과목 목록', /고급 물리학/.test(await page.locator('#proSubj').innerText()));
  check('학교 화면 학점 표시', await page.locator('#currGrid .pill[data-cr]').count() > 0);
  await page.locator('#proSubj').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${E2E.SHOTS}/p9-school.png` });
  await load(page, lack, '기계공학과', 3);
  const lt = await card(page, '고급 물리학').innerText();
  check(`[${lack.e.name}] 과목표가 부족하면 확인 필요`, /학교 개설 확인 필요/.test(lt) && !/공동교육과정 추천/.test(lt), lt);
  await load(page, daejeon, '기계공학과');
  check('확인된 누리집이 없는 시도는 전국 안내', (await page.locator('.advguide a').first().getAttribute('href')) === adv.national[0].url);
  await load(page, none, '항공우주공학과');
  check('학과 목록이 없으면 계열 기준이라고 밝힌다', /항공우주공학과 전용 추천은 아직 없어 .*계열/.test(await page.locator('#advRec').innerText()), await page.locator('#advRec').innerText().then(t => t.slice(0, 200)));
  await load(page, none, '디자인학과');
  check('자료가 없는 계열은 없다고 말한다', /아직 없습니다/.test(await page.locator('#advRec').innerText()) && !(await page.locator('.advcard').count()));
  await load(page, none, null, 2, 'nat');
  check('계열만 골라도 추천', await page.locator('.advcard').count() === adv.majors.nat.length);
  check('콘솔 오류 0 (PC)', !errs.length, errs.slice(0, 3)); await ctx.close();
}

/* 3. 자료 파일이 깨져도 앱은 돈다 */
{
  const { ctx, page } = await open(PC);
  await page.evaluate(() => Advanced.setData(null)); await load(page, none, '기계공학과');
  check('자료가 없어도 과목 화면이 나온다', await page.locator('#builder .opt').count() > 5 && !(await page.locator('.advcard').count()));
  await page.evaluate(() => JinroHost.go('report')); check('자료가 없어도 리포트가 나온다', /내 과목 설계/.test(await page.locator('#report').innerText()));
  await ctx.close();
}

/* 4. 전국 학교 전수 — 추천 화면의 판정을 자료에서 따로 센 값과 견준다 */
{
  const PART = 4, sweep = async k => {
    const { ctx, page, errs } = await open(PC);
    const r = await page.evaluate(async list => {
      const H = window.JinroHost, out = [], ps = H.S.programIndex.programs;
      for (const [i, p] of list) {
        const pr = ps[i % ps.length], g = i % 2 ? 3 : 2;
        const doc = await (await fetch('data/' + p)).json(), t = H.tracksFor(doc, g)[0];
        await H.loadProfile(Object.assign(Store.blank('t'), { entryGrade: g, schoolPath: p, trackId: t.trackId, majorId: pr.majorId, programId: pr.programId }), false);
        H.renderBuilder();
        const txt = document.querySelector('#advRec').textContent + document.querySelector('#proSubj').textContent;
        out.push({ p, t: t.trackId, bad: /null|NaN|undefined/.test(txt), cards: [...document.querySelectorAll('.advcard')].map(c => [c.dataset.adv, c.querySelector('.advst').textContent]) });
      }
      Store.remove('t'); return out;
    }, docs.map((x, i) => [i, x.e.path]).filter(([i]) => i % PART === k));
    await ctx.close(); return { r, errs };
  };
  const parts = await Promise.all([0, 1, 2, 3].map(sweep)), r = parts.flatMap(x => x.r), wrong = [];
  const byPath = new Map(docs.map(x => [x.e.path, x.d])), tally = {};
  r.forEach(x => {
    const d = byPath.get(x.p), t = d.tracks.find(q => q.trackId === x.t);
    const names = new Set([...t.phases.flatMap(p => p.options.map(o => norm(o.subject))), ...Object.values((t.creditPlan || {}).byGrade || {}).flat().map(o => norm(o.subject))]);
    const short = !!t.partialTable || ['miss', 'thin'].includes((t.pickInfo || {})[3]) || !t.phases.some(p => p.grade !== 2 && p.options.length);
    x.cards.forEach(([n, label]) => { tally[label] = (tally[label] || 0) + 1;
      const there = names.has(norm(n)), says = /우리 학교에 있음|학교가 공동교육과정/.test(label);
      if (there !== says || (short && label === '공동교육과정 추천')) wrong.push([d.name, n, label]); });
  });
  check('전국 학교 모두 확인', r.length === docs.length, r.length);
  check('개설 여부 판정이 자료와 같다', !wrong.length, wrong.slice(0, 8));
  check('빈 값 글자 없음', !r.some(x => x.bad), r.filter(x => x.bad).slice(0, 5));
  check('콘솔 오류 0 (전수)', !parts.some(x => x.errs.length), parts.flatMap(x => x.errs).slice(0, 3));
  console.log('참고 — 이수 경로 분포', tally);
}
await browser.close();
results.forEach(r => console.log((r.ok ? '✅ ' : '❌ ') + r.name + (r.ok ? '' : ' → ' + JSON.stringify(r.got))));
console.log(`${results.filter(r => r.ok).length}/${results.length}`);
process.exit(results.every(r => r.ok) ? 0 : 1);
