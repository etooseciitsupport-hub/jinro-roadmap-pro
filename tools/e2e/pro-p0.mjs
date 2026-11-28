// PRO P0 점검 — 이름·버전 일치, 진단실 연결 제외, jrp.* 저장 분리, 기존 진로설계 기록 가져오기(복사만), 기존 jinro.* 키 쓰기 0건
import fs from 'node:fs';
import path from 'node:path';
import { chromium, E2E } from './_env.mjs';

const results = [];
const check = (name, ok, got) => results.push({ name, ok: !!ok, got });

/* 버전 — core.js VERSION 과 index.html 의 ?v= 가 모두 같아야 캐시가 깨진다 */
const core = fs.readFileSync(path.join(E2E.ROOT, 'assets/js/core.js'), 'utf8');
const html = fs.readFileSync(path.join(E2E.ROOT, 'index.html'), 'utf8');
const ver = (core.match(/const VERSION = '([^']+)'/) || [])[1];
const vs = [...new Set([...html.matchAll(/\?v=([\w.-]+)/g)].map(m => m[1]))];
check('버전 일치 (core.js = index.html ?v=)', ver && vs.length === 1 && vs[0] === ver, `${ver} / ${vs.join(',')}`);

const LEGACY = {
  '가져올학생': { profileVersion: '5.0', studentKey: '가져올학생', studentName: '가져올학생', nameConsent: true, grades: null,
    schoolId: null, schoolName: null, schoolPath: null, trackId: null, entryGrade: 2, majorId: null, takenSubjects: [], takenLocked: false,
    chosenSubjects: [], manualSubjects: [], programId: null, topicIdx: {}, record: null, history: [], createdAt: '2026-11-01 10:00', updatedAt: '2026-11-01 10:00' },
};
const LEGACY_RAW = JSON.stringify(LEGACY);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1300, height: 950 } });
/* 첫 방문 전에 기존 진로설계 기록을 심고, jinro.* 키에 쓰는 시도를 모두 기록한다 */
await ctx.addInitScript(raw => {
  if (!sessionStorage.getItem('__seeded')) localStorage.setItem('jinro.profiles.v4', raw);
  const orig = Storage.prototype.setItem, rm = Storage.prototype.removeItem;
  /* 새로고침을 넘어 누적되도록 sessionStorage 에 남긴다 */
  const log = k => { const a = JSON.parse(sessionStorage.getItem('__legacyWrites') || '[]'); a.push(k); sessionStorage.setItem('__legacyWrites', JSON.stringify(a)); };
  Storage.prototype.setItem = function (k, v) { if (this === localStorage && String(k).startsWith('jinro.') && sessionStorage.getItem('__seeded') === 'done') log(k); return orig.call(this, k, v); };
  Storage.prototype.removeItem = function (k) { if (this === localStorage && String(k).startsWith('jinro.')) log('remove:' + k); return rm.call(this, k); };
  sessionStorage.setItem('__seeded', 'done');
}, LEGACY_RAW);
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => errs.push(e.message));
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(E2E.BASE, { waitUntil: 'networkidle' }); await page.waitForTimeout(500);

check('이름 — 247 진로 학습 로드맵 PRO', (await page.title()) === '247 진로 학습 로드맵 PRO' && (await page.locator('header h1').innerText()).includes('247 진로 학습 로드맵 PRO'));
check('진단실 연결 제외 (JinroBridge 없음)', await page.evaluate(() => typeof window.JinroBridge === 'undefined'));
check('가져오기 안내 — 1명', (await page.locator('#importJinro').innerText()).includes('1명'));
await page.click('#importJinroBtn'); await page.waitForTimeout(800);
check('가져온 뒤 안내 배너', (await page.locator('#banners').innerText()).includes('1명을 가져왔습니다'));
check('가져온 뒤 안내 상자 사라짐', (await page.locator('#importJinro').innerText()).trim() === '');
const opts = await page.locator('#profileSel option').allTextContents();
check('학생 명단에 가져온 학생', opts.some(o => o.includes('가져올학생')), opts.join(' | '));
const stored = await page.evaluate(() => ({ jrp: JSON.parse(localStorage.getItem('jrp.profiles.v1') || '{}'), legacy: localStorage.getItem('jinro.profiles.v4') }));
check('PRO 저장소에 복사 + 가져오기 이력', stored.jrp['가져올학생'] && stored.jrp['가져올학생'].history.some(h => h.step === '가져오기'));
check('원래 진로설계 기록은 그대로 (바이트 동일)', stored.legacy === LEGACY_RAW);

/* 가져온 학생으로 설계를 조금 진행하고 저장 — 그동안에도 jinro.* 쓰기가 없어야 한다 */
await page.selectOption('#profileSel', '가져올학생');
await page.click('#loadBtn'); await page.waitForTimeout(600);
await page.click('#toSchool'); await page.waitForTimeout(300);
await page.fill('#schoolSearch', '경기고'); await page.waitForTimeout(400);
await page.click('#acList button'); await page.waitForTimeout(700);
await page.click('#saveBtn').catch(() => {}); await page.waitForTimeout(300);
await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(500);
const after = await page.evaluate(() => ({ jrp: JSON.parse(localStorage.getItem('jrp.profiles.v1') || '{}'), legacy: localStorage.getItem('jinro.profiles.v4'), theme: localStorage.getItem('jinro.theme'), writes: JSON.parse(sessionStorage.getItem('__legacyWrites') || '[]') }));
check('PRO에 학교 저장됨', after.jrp['가져올학생'] && after.jrp['가져올학생'].schoolName === '경기고등학교', after.jrp['가져올학생'] && after.jrp['가져올학생'].schoolName);
check('원래 진로설계 기록은 여전히 그대로', after.legacy === LEGACY_RAW);
check('jinro.* 키 쓰기·삭제 0건 (가져오기·설계·저장·새로고침 전체)', after.writes.length === 0, after.writes.join(','));
check('기존 테마 키(jinro.theme)도 쓰지 않음', after.theme === null, after.theme);
check('이미 가져온 학생은 다시 안내하지 않음', (await page.locator('#importJinro').innerText()).trim() === '');
check('콘솔·페이지 오류 0건', errs.length === 0, errs.slice(0, 3).join(' | '));

await browser.close();
const w = Math.max(...results.map(r => r.name.length));
results.forEach(r => console.log(`${r.ok ? '✅' : '❌'} ${r.name.padEnd(w)}${r.ok || r.got === undefined ? '' : '  → ' + r.got}`));
const fail = results.filter(r => !r.ok).length;
console.log(`\n${results.length - fail}/${results.length} 통과`);
process.exit(fail ? 1 : 0);
