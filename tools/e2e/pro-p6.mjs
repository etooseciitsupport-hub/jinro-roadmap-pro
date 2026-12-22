// P6 E2E — 서울 추가 학교: 자료 규칙, 입학연도별 편제, 학기 묶음, 학교 지정 과목, 추가 학교 전부 열어 보기
// 실행: PW=/경로/playwright/index.mjs node tools/e2e/pro-p6.mjs
import fs from 'node:fs';
import path from 'node:path';
import { chromium, E2E } from './_env.mjs';

const results = [];
const check = (name, ok, got) => results.push({ name, ok: !!ok, got });
const read = p => JSON.parse(fs.readFileSync(path.join(E2E.ROOT, 'data', p), 'utf8'));
const entries = read('regions.json').sido.flatMap(s => s.sigungu.flatMap(g => g.schools)).filter(s => /-\d{7}$/.test(s.schoolId));
const docs = entries.map(e => ({ e, d: read(e.path) }));

/* 1. 자료 규칙 — 화면 없이 파일만 본다 */
{
  const bad = { pick: [], sum: [], dup: [], fixed: [], prov: [], y26: [] };
  docs.forEach(({ e, d }) => {
    if (!d.tracks.some(t => t.cohort === 2026)) bad.y26.push(e.name);
    if (!/공시 문서 「.+」/.test(d.provenance.curriculum.evidence)) bad.prov.push(e.name);
    d.tracks.forEach(t => {
      const id = `${e.name} ${t.trackId}`, fx = new Set(Object.entries(t.creditPlan.byGrade).filter(([g]) => g > 1).flatMap(([, a]) => a.map(x => x.subject)));
      t.phases.forEach(p => {
        const n = p.options.map(o => o.subject);
        if (p.options.length < Math.ceil(p.requiredPickCount / p.semesters.length)) bad.pick.push(id + p.label);
        if (new Set(n).size !== n.length) bad.dup.push(id + p.label);
        n.filter(x => fx.has(x)).forEach(x => bad.fixed.push(`${id} ${x}`));
      });
      for (const g of [2, 3]) {   // 한 해 학점 = 지정 과목 + 선택 묶음
        const c = t.phases.filter(p => p.grade === g).reduce((a, p) => a + p.totalCredits, 0) + t.creditPlan.byGrade[g].reduce((a, x) => a + Number(x.credits), 0);
        if (c < 50 || c > 70) bad.sum.push(`${id} ${g}학년 ${c}`);
      }
    });
  });
  /* 두 과목이 한 칸으로 붙어 읽힌 이름 — 여러 학교가 쓰는 과목 두 개를 그대로 이은 이름이면 잘못 */
  const cnt = {}, nz = x => x.replace(/[\s·]/g, '');
  docs.forEach(({ d }) => new Set(d.tracks.flatMap(t => [...t.phases.flatMap(p => p.options), ...Object.values(t.creditPlan.byGrade).flat()].map(o => nz(o.subject)))).forEach(n => { cnt[n] = (cnt[n] || 0) + 1; }));
  const known = Object.keys(cnt).filter(n => cnt[n] >= 5 && n.length >= 4), kset = new Set(known);
  const glued = Object.keys(cnt).filter(n => cnt[n] < 5 && known.some(k => n.startsWith(k) && kset.has(n.slice(k.length))));
  check('두 과목이 붙은 이름 0', !glued.length, glued);
  const typed = Object.keys(cnt).length && docs.flatMap(({ e, d }) => d.tracks.flatMap(t => [...t.phases.flatMap(p => p.options), ...Object.values(t.creditPlan.byGrade).flat()].filter(o => /^(공통|일반|진로|융합) (?!(키스톤|캡스톤) 디자인)/.test(o.subject)).map(o => `${e.name} ${o.subject}`)));
  check('과목 유형 글자가 이름에 붙지 않았다', !typed.length, typed);
  /* 음악중점·관악부처럼 일부 학생만 듣는 편제가 일반과정으로 실리면 고를 과목이 크게 적다 */
  const thin = docs.flatMap(({ e, d }) => d.tracks.filter(t => t.label.startsWith('일반과정') && new Set(t.phases.flatMap(p => p.options.map(o => o.subject))).size < 35).map(t => `${e.name} ${t.trackId}`));
  check('일반과정은 고를 과목이 35개 이상', !thin.length, thin);
  check('추가 학교 150곳 안팎', docs.length >= 145, docs.length);
  check('모두 2026학년도 입학생 표가 있다', !bad.y26.length, bad.y26);
  check('근거에 공시 문서 이름이 있다', !bad.prov.length, bad.prov);
  check('택N이 과목 수를 넘지 않는다', !bad.pick.length, bad.pick);
  check('한 묶음에 같은 과목이 두 번 없다', !bad.dup.length, bad.dup);
  check('학년 학점 합(지정+선택)이 50~70 (문서 합계와 맞는 구일고 50·광문고 70 포함)', !bad.sum.length, bad.sum);
  console.log('참고 — 지정이면서 선택에도 있는 과목', bad.fixed.length, bad.fixed.slice(0, 5));
}

const browser = await chromium.launch({});
const PHONE = { viewport: { width: 375, height: 812 }, fresh: true };
async function open(opt) {
  const ctx = await browser.newContext(opt), page = await ctx.newPage(), errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(E2E.BASE, { waitUntil: 'networkidle' });
  return { ctx, page, errs };
}
const pick = async (p, name) => { await p.locator('#onb .ch', { hasText: name }).first().click(); await p.waitForTimeout(250); };
async function start(p, grade, school) {
  await p.waitForSelector('#onb:not([hidden])');
  await p.locator('.onb-foot .btn').first().click();
  await pick(p, grade); await p.fill('#onb input', school); await pick(p, school);
}
const finish = async p => {
  await p.fill('#onb input', '컴퓨터'); await pick(p, '컴퓨터공학과');
  if ((await p.locator('#onbTitle').innerText()).includes('2학년 때')) await p.locator('.onb-foot .btn').first().click();
  await p.click('.onb-foot .ghost'); await p.waitForSelector('#homeGrid .hcol.on li[data-sub]');
};

/* 2. 2학년 준비 · 과정 여럿 */
async function grade2() {
  const { ctx, page: p, errs } = await open(PHONE);
  await start(p, '2학년부터', '경복고등학교');
  const t = await p.locator('#onb .ch b').allTextContents();
  check('2학년 준비 → 2026학년도 입학생 과정만 묻는다', t.length === 2 && t.every(x => x.includes('2026학년도')), t);
  await pick(p, '일반과정'); await finish(p);
  const tabs = await p.locator('#homeTabs button').allTextContents();
  check('학기 묶음이 여럿이어도 학년별 한 칸', tabs.join() === '2학년,3학년', tabs);
  const sem = await p.locator('.hcol.on li.sem b').allTextContents();
  check('칸 안에서 1·2학기로 나눠 보인다', /1학기/.test(sem.join()) && /2학기/.test(sem.join()), sem);
  check('모두 듣는 과목을 펼쳐 볼 수 있다', (await p.locator('.hcol.on .fixed').textContent()).includes('대수'));
  const miss = await p.locator('#homeMiss').textContent();
  check('학교 지정 과목을 "없는 핵심 과목"이라 하지 않는다', !/미적분Ⅰ|대수|확률과 통계/.test(miss), miss);
  check('학년 단위 안내를 쓰지 않는다', !(await p.locator('#homeNote').textContent()).includes('학년 단위'));
  check('화면 가로 넘침 0', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.screenshot({ path: path.join(E2E.SHOTS, 'p6-home.png'), fullPage: true });
  check('2학년 준비 콘솔 오류 0', !errs.length, errs); await ctx.close();
}
/* 3. 3학년 준비 · 2025 입학생 표 / 그 표가 없는 학교 */
async function grade3() {
  const { ctx, page: p, errs } = await open(PHONE);
  await start(p, '3학년만', '덕성여자고등학교');
  check('3학년 준비 · 과정 하나면 과정 질문이 없다', (await p.locator('#onbTitle').innerText()).includes('학과'));
  await p.fill('#onb input', '컴퓨터'); await pick(p, '컴퓨터공학과');
  const h = await p.locator('.onb-sem').allTextContents();
  check('들은 과목을 학기 묶음별로 고른다', h.length >= 2 && h.every(x => /학기/.test(x)), h);
  await p.screenshot({ path: path.join(E2E.SHOTS, 'p6-taken.png') });
  await p.locator('.onb-pool button').first().click(); await p.locator('.onb-foot .btn').first().click();
  await p.click('.onb-foot .ghost'); await p.waitForSelector('#homeGrid .hcol.on li[data-sub]');
  check('3학년 준비 → 2025학년도 입학생 표', (await p.locator('#homeSub').textContent()).includes('2025학년도 입학생'));
  check('들은 과목 칸은 한 번만', (await p.locator('#homeTabs button').allTextContents()).join() === '2학년,3학년');
  check('3학년 준비 콘솔 오류 0', !errs.length, errs); await ctx.close();

  const no25 = docs.find(x => !x.d.tracks.some(t => t.cohort === 2025) && x.d.tracks.length === 1);
  const b = await open(PHONE); await start(b.page, '3학년만', no25.e.name); await finish(b.page);
  check('2025 표가 없는 학교는 그렇다고 알린다', (await b.page.locator('#homeNote').textContent()).includes('2025학년도 입학생 편제표를 확인하지 못해'), no25.e.name);
  await b.ctx.close();
}
/* 4. 추가 학교 전부 — 2·3학년 준비로 열어 고른 수와 묶음 상한을 본다 */
async function sweep(part, of) {
  const { ctx, page: p, errs } = await open({ viewport: { width: 1280, height: 900 } });
  const r = await p.evaluate(async list => {
    const H = window.JinroHost, out = [], progs = ['컴퓨터공학과', '경영학과', '의예과', '국어국문학과'].map(n => H.S.programIndex.programs.find(x => x.name === n)).filter(Boolean);
    for (const [i, e] of list.entries()) for (const g of [2, 3]) {
      const pr = progs[(i + g) % progs.length], doc = await (await fetch('data/' + e.path)).json();
      const t = H.tracksFor(doc, g)[0], prof = Object.assign(Store.blank('t' + i + g), { entryGrade: g, schoolPath: e.path, trackId: t.trackId, majorId: pr.majorId, programId: pr.programId });
      await H.loadProfile(prof, false); H.autoSelect(); H.renderBuilder(); H.renderHome();
      const over = [...document.querySelectorAll('#builder .pool-group .gh .rule')].map(x => x.textContent.match(/(\d+) \/ (\d+)/)).filter(m => m && +m[1] > +m[2]).length;
      const m = document.querySelector('#homeMeter').textContent.match(/(\d+)\/ ?(\d+)/), chips = document.querySelectorAll('#homeGrid li[data-sub]').length;
      out.push({ n: e.name + g, over, picked: m && +m[1], need: m && +m[2], cols: document.querySelectorAll('#homeTabs button').length, chips });
      Store.remove('t' + i + g);
    }
    return out;
  }, entries.filter((_, i) => i % of === part));
  await ctx.close(); return { r, errs };
}
const [, , ...parts] = await Promise.all([grade2(), grade3(), sweep(0, 3), sweep(1, 3), sweep(2, 3)]);
const all = parts.flatMap(x => x.r), errs = parts.flatMap(x => x.errs);
check('추가 학교 전부 열림', all.length === entries.length * 2, all.length);
check('고른 과목이 묶음 상한을 넘지 않는다', !all.some(x => x.over || x.picked > x.need), all.filter(x => x.over || x.picked > x.need).slice(0, 5));
check('모든 학교에서 추천 과목이 나온다', all.every(x => x.need > 0 && x.picked > 0), all.filter(x => !(x.need > 0 && x.picked > 0)).slice(0, 8));
check('학년 칸은 1~2개', all.every(x => x.cols <= 2), all.filter(x => x.cols > 2).slice(0, 3));
check('전체 열어 보기 콘솔 오류 0', !errs.length, errs.slice(0, 3));
await browser.close();
results.forEach(r => console.log(r.ok ? 'PASS' : 'FAIL', r.name, r.ok ? '' : JSON.stringify(r.got)));
console.log(`${results.filter(r => r.ok).length}/${results.length} 통과`);
process.exit(results.every(r => r.ok) ? 0 : 1);
