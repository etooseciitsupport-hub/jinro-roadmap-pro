// P4 E2E — 자료 출처(provenance) 화면 표기(기준연도·구분·미기재)와 validate 출처 검사(누락·근거 없음·잘못된 연도 → 오류)를 확인한다
// 실행: PW=/경로/playwright/index.mjs node tools/e2e/pro-p4.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium, E2E } from './_env.mjs';

const results = [];
const check = (name, ok, got) => results.push({ name, ok: !!ok, got });

/* ---------- validate ---------- */
const run = root => { try { return { code: 0, out: execFileSync('node', [path.join(E2E.ROOT, 'tools/validate.mjs'), root], { encoding: 'utf8' }) }; } catch (e) { return { code: e.status, out: String(e.stdout) }; } };
const ok = run(E2E.ROOT);
check('validate 통과 (오류 0)', ok.code === 0, ok.out.slice(-200));
check('validate 출처 41건 이상 기록', Number((ok.out.match(/출처: (\d+)건/) || [])[1]) >= 41, (ok.out.match(/출처:[^\n]*/) || [''])[0]);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jrp-p4-'));
fs.cpSync(path.join(E2E.ROOT, 'data'), path.join(tmp, 'data'), { recursive: true });
const edit = (rel, fn) => { const f = path.join(tmp, 'data', rel); const d = JSON.parse(fs.readFileSync(f, 'utf8')); fn(d); fs.writeFileSync(f, JSON.stringify(d)); };
edit('schools/seoul/gangnam/seoul-gangnam-gaepo.json', d => { delete d.provenance; });
edit('reference-groups.json', d => { d.provenance.evidence = ''; });
edit('schools/seoul/gangnam/seoul-gangnam-gyeonggi.json', d => { d.provenance.achievement.baseYear = 2099; });
edit('schools/seoul/gangnam/seoul-gangnam-jinseon.json', d => { d.provenance.achievement.baseYear = 2024; });
edit('majors/hum.json', d => { d.recommendedSubjects.push('역사로 탐구하는 현대세계'); });
const bad = run(tmp);
check('출처 없는 학교 → 오류', bad.code === 1 && /seoul-gangnam-gaepo\.json — provenance\.curriculum\(출처\)가 없습니다/.test(bad.out));
check('근거(evidence) 빈 출처 → 오류', /reference-groups\.json — provenance\.evidence\(근거\)가 없습니다/.test(bad.out));
check('말이 안 되는 기준연도 → 오류', /baseYear는 2015~2035/.test(bad.out));
check('학교끼리 학업성취 연도 섞임 → 경고', /학업성취 기준연도가 섞여 있습니다/.test(bad.out));
check('계열 파일의 비공식 과목 표기 → 경고', /"역사로 탐구하는 현대세계"\(majors\/hum\.json\)/.test(bad.out));
check('공식 과목명 통일 후 경고 0', !ok.out.includes('같은 과목으로 보이는 표기') && /오류 0건|모두 정상/.test(ok.out));
fs.rmSync(tmp, { recursive: true, force: true });

/* ---------- 화면 ---------- */
const browser = await chromium.launch({});
const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
const errs = [];
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', e => errs.push(e.message));
await page.goto(E2E.BASE, { waitUntil: 'networkidle' }); await page.waitForTimeout(500);

/* 학교 고르기 전에도 출처 표는 열린다 */
await page.click('#provBox summary'); await page.waitForTimeout(600);
check('출처 표 — 학교 고르기 전 11행', (await page.locator('#provBody table.prov tbody tr').count()) === 11);
await page.click('#provBox summary');

const pick = async q => {
  await page.click('#steps button[data-step="start"]'); await page.waitForTimeout(200);
  if (!(await page.locator('#nameConsent').isChecked())) { await page.check('#nameConsent'); await page.fill('#nameInput', '테스트-p4'); }
  await page.click('#toSchool'); await page.waitForTimeout(300);
  await page.fill('#schoolSearch', q); await page.waitForTimeout(400);
  await page.click('#acList button'); await page.waitForTimeout(800);
};
await pick('경기고');
let note = await page.locator('#schoolNote').innerText();
check('경기고 — 편제 2026학년도·학업성취 2025학년도', note.includes('2026학년도') && note.includes('2025학년도'), note);
check('경기고 — 공개데이터 표기', note.includes('공개데이터'));
check('학교 비교 — 기준연도(내 학교·참조군) 표기', (await page.locator('#basketNote').innerText()).includes('참조군 학년도 미기재'));

await pick('개포고');
note = await page.locator('#schoolNote').innerText();
check('개포고 — 편제 학년도 미기재(지어내지 않음)', /편제 출처:[^\n]*학년도 미기재/.test(note), note);

await pick('유성여');
note = await page.locator('#schoolNote').innerText();
check('유성여고 — 학교 제공 표기', note.includes('학교 제공'), note);
const achNotes = (await page.locator('#p-school .note').allInnerTexts()).join(' ');
check('유성여고 — 학업성취 배지가 "공개데이터"로 고정되지 않음', achNotes.includes('학교 제공') && !/학업성취사항[^·]*· 2025학년도 공개데이터/.test(achNotes));

await page.click('#provBox summary'); await page.waitForTimeout(600);
const prov = await page.locator('#provBody').innerText();
check('출처 표 — 고른 학교 2행 + 11행', (await page.locator('#provBody table.prov tbody tr').count()) === 13);
check('출처 표 — 근거 칸', prov.includes('legacy/index.html') || prov.includes('source 필드'));

await page.click('#steps button[data-step="report"]'); await page.waitForTimeout(900);
const rep = await page.locator('#report').innerText();
check('리포트 — 편제·학업성취 출처', rep.includes('편제 출처') && rep.includes('학업성취 출처'));
check('리포트 — 참조군 기준연도 안내', rep.includes('참조군 집계'));
check('콘솔 오류 0', !errs.length, errs.join(' | '));
await browser.close();

const w = Math.max(...results.map(r => r.name.length));
results.forEach(r => console.log(`${r.ok ? '✅' : '❌'} ${r.name.padEnd(w)}${r.ok || r.got === undefined ? '' : '  → ' + String(r.got).replace(/\s+/g, ' ').slice(0, 200)}`));
const fail = results.filter(r => !r.ok).length;
console.log(`\n${results.length - fail}/${results.length} 통과`);
process.exit(fail ? 1 : 0);
