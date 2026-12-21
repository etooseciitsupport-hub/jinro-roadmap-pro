// P5 E2E — 새 학과 11개(공학 5·사회인문 4·교육예체능 2)의 핵심 과목 판정·과목 근거 표시·리포트 근거, 교육·예체능 계열 카드, 탐구 자료 15과목을 확인한다
// 실행: PW=/경로/playwright/index.mjs node tools/e2e/pro-p5.mjs
import fs from 'node:fs';
import { chromium, E2E } from './_env.mjs';

const results = [];
const check = (name, ok, got) => results.push({ name, ok: !!ok, got });
const NEW = {
  architecture: ['서울대학교', '연세대학교', '중앙대학교', '부산대학교', '경희대학교', '광운대학교'],
  industrial: ['서울대학교', '연세대학교', '부산대학교', '경희대학교'],
  biotech: ['연세대학교', '중앙대학교', '경희대학교'],
  environmental: ['부산대학교', '경희대학교', '광운대학교', '강원대학교'],
  aerospace: ['서울대학교', '부산대학교'],
  socialwelfare: ['강원대학교'],
  geography: ['강원대학교', '경희대학교'],
  french: ['강원대학교'],
  japanese: ['강원대학교'],
  physed: ['강원대학교', '서울대학교'],
  design: ['강원대학교', '서울대학교'],
};
const idx = JSON.parse(fs.readFileSync(E2E.ROOT + '/data/programs/index.json', 'utf8'));
const n = x => String(x).replace(/\s/g, '').replace(/Ⅱ/g, 'II').replace(/Ⅰ/g, 'I');
/* 앱과 같은 2015↔2022 대응 규칙(subject-map-2015.json)으로 같은 과목을 묶는다 */
const pairs = JSON.parse(fs.readFileSync(E2E.ROOT + '/data/subject-map-2015.json', 'utf8')).pairs;
const same = (a, b) => n(a) === n(b) || pairs.some(q => { const g = [q.y2022, ...(q.y2015 || [])].map(n); return g.includes(n(a)) && g.includes(n(b)); });

const browser = await chromium.launch({});
const p = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
const errs = [];
p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', e => errs.push(e.message));
await p.goto(E2E.BASE, { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
await p.check('#nameConsent'); await p.fill('#nameInput', '테스트-p5');
await p.click('#toSchool'); await p.waitForTimeout(300);
await p.fill('#schoolSearch', '경기고'); await p.waitForTimeout(400);
await p.click('#acList button'); await p.waitForTimeout(700);

await p.click('#steps button[data-step="major"]'); await p.waitForTimeout(300);
const fieldNames = await p.locator('#fields .field h3').allInnerTexts();
check('계열 카드 5개(교육·예체능 포함)', fieldNames.length === 5 && fieldNames.includes('교육·예체능'), fieldNames.join(','));
check('탐구 자료 15과목', (await p.evaluate(() => Object.keys(window.JinroHost.S.research.subjects).length)) === 15);

for (const [id, univs] of Object.entries(NEW)) {
  const prog = idx.programs.find(x => x.programId === id);
  if (!prog) { check(`${id} 학과 목록에 있음`, false); continue; }
  const doc = JSON.parse(fs.readFileSync(E2E.ROOT + '/data/' + prog.path, 'utf8'));
  await p.click('#steps button[data-step="major"]'); await p.waitForTimeout(200);
  await p.click(`#fields .field[data-id="${prog.majorId}"]`); await p.waitForTimeout(350);
  const card = p.locator('#progGrid .progcard:not(.soon)', { hasText: prog.name }).first();
  if (!(await card.count())) { check(`${prog.name} 카드`, false); continue; }
  await card.click(); await p.waitForTimeout(400);
  const basis = await p.locator('#road .basis').innerText().catch(() => '');
  check(`${prog.name} — 과목 근거 대학 표시`, univs.every(u => basis.includes(u)), basis.slice(0, 160));
  const road = await p.locator('#road').innerText();
  const m = road.match(/핵심 과목 중 (.+?) 은\(는\) 내 학교에 미개설/);
  const missing = m ? m[1].split(', ').map(n) : [];
  await p.click('#toDesign'); await p.waitForTimeout(300);
  await p.click('#resetBtn'); await p.waitForTimeout(200);
  await p.click('#applyRec'); await p.waitForTimeout(400);
  const sel = (await p.locator('#selList span').allTextContents()).map(n);
  const offeredCore = doc.coreSubjects.filter(c => !missing.includes(n(c)));
  check(`${prog.name} — 개설된 핵심 과목 자동 선택 ${offeredCore.length}/${doc.coreSubjects.length}`, offeredCore.every(c => sel.some(x => same(x, c))), `선택 ${sel.join(',')} / 미개설 ${missing.join(',')}`);
}

/* 리포트에 근거 */
await p.click('#steps button[data-step="report"]'); await p.waitForTimeout(900);
const rep = await p.locator('#report').innerText();
check('리포트 — 마지막 학과(디자인학과) 과목 근거', rep.includes('과목 근거(대학 공개 가이드)') && rep.includes('강원대학교'));

/* 기존 학과는 '내부 정리'로 밝힘 */
await p.click('#steps button[data-step="major"]'); await p.waitForTimeout(200);
await p.click('#fields .field[data-id="eng"]'); await p.waitForTimeout(350);
await p.locator('#progGrid .progcard:not(.soon)', { hasText: '기계공학과' }).first().click(); await p.waitForTimeout(400);
check('기존 학과 — 과목 근거 "내부 정리" 표시', (await p.locator('#road .basis').innerText()).includes('내부 정리'));
check('콘솔 오류 0', !errs.length, errs.join(' | '));
await browser.close();

const w = Math.max(...results.map(r => r.name.length));
results.forEach(r => console.log(`${r.ok ? '✅' : '❌'} ${r.name.padEnd(w)}${r.ok || r.got === undefined ? '' : '  → ' + String(r.got).replace(/\s+/g, ' ').slice(0, 220)}`));
const fail = results.filter(r => !r.ok).length;
console.log(`\n${results.length - fail}/${results.length} 통과`);
process.exit(fail ? 1 : 0);
