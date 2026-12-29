/* 진로설계 기록 가져오기 — 두 보드의 학교 번호가 다를 때 같은 학교로 이어지는지, 없는 학교는 알려 주는지 본다
   실행: node tools/e2e/pro-p13.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { chromium, E2E } from './_env.mjs';
let fail = 0;
const ok = (n, c, x) => { if (!c) fail++; console.log((c ? '✅ ' : '❌ ') + n + (c || x === undefined ? '' : ' — ' + JSON.stringify(x))); };
const student = (name, schoolId, schoolName, schoolPath, trackId, extra) => ({ profileVersion: '5.0', studentKey: name, studentName: name, nameConsent: true,
  schoolId, schoolName, schoolPath, trackId, entryGrade: 2, majorId: 'eng', programId: 'mechanical', chosenSubjects: ['기하', '물리학'], takenSubjects: [], manualSubjects: [], topicIdx: {}, history: [], updatedAt: '2026-12-29 09:00', ...extra });
const seed = {
  같은번호: student('같은번호', 'seoul-gangnam-gyeonggi', '경기고등학교', 'schools/seoul/gangnam/seoul-gangnam-gyeonggi.json', 'general'),
  다른번호: student('다른번호', 'seoul-gangdong-4d12fa54', '강일고등학교', 'schools/seoul/gangdong/seoul-gangdong-4d12fa54.json', 'y2022'),
  없는학교: student('없는학교', 'seoul-seongbuk-f8975288', '서울동구고등학교', 'schools/seoul/seongbuk/seoul-seongbuk-f8975288.json', 'y2015'),
  지역다름: student('지역다름', 'busan-donggu-00000000', '강일고등학교', 'schools/busan/donggu/busan-donggu-00000000.json', 'y2022'),
  학교없음: student('학교없음', null, null, null, null),
};
const raw = JSON.stringify(seed);
const b = await chromium.launch({}); const p = await b.newPage({ viewport: { width: 1200, height: 900 } }), errs = [];
p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); p.on('response', r => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
await p.addInitScript(v => { if (!localStorage.getItem('jinro.profiles.v4')) localStorage.setItem('jinro.profiles.v4', v); }, raw);
await p.goto(E2E.BASE, { waitUntil: 'networkidle' });
await Promise.all([p.waitForEvent('load'), p.evaluate(() => document.getElementById('importJinroBtn').click())]);
await p.waitForLoadState('networkidle'); await p.waitForTimeout(500);
const got = await p.evaluate(() => JSON.parse(localStorage.getItem('jrp.profiles.v1')));
const regions = JSON.parse(fs.readFileSync(path.join(E2E.ROOT, 'data/regions.json'), 'utf8'));
const gangil = regions.sido.find(s => s.dir === 'seoul').sigungu.find(g => g.dir === 'gangdong').schools.find(s => s.name === '강일고등학교');
ok('번호가 같은 학교는 그대로', got.같은번호.schoolPath === seed.같은번호.schoolPath && got.같은번호.trackId === 'general');
ok('번호가 다르면 이름·지역으로 같은 학교를 찾는다', got.다른번호.schoolId === gangil.schoolId && got.다른번호.schoolPath === gangil.path, got.다른번호.schoolId);
ok('PRO에 없는 학교는 학교만 비운다', got.없는학교.schoolId === null && got.없는학교.schoolPath === null && got.없는학교.programId === 'mechanical' && got.없는학교.chosenSubjects.length === 2);
ok('이름이 같아도 지역이 다르면 잇지 않는다', got.지역다름.schoolId === null);
ok('학교를 안 고른 학생도 가져온다', got.학교없음.programId === 'mechanical');
const banner = await p.locator('#banners').innerText();
ok('없는 학교를 이름으로 알린다', banner.includes('5명을 가져왔습니다') && banner.includes('서울동구고등학교') && banner.includes('다시 골라'), banner);
ok('원래 진로설계 기록은 그대로', await p.evaluate(() => localStorage.getItem('jinro.profiles.v4')) === raw);
const open = async n => { await p.evaluate(x => { const s = document.getElementById('profileSel'); s.value = x; document.getElementById('loadBtn').click(); }, n); await p.waitForTimeout(1500); return p.evaluate(x => JSON.parse(localStorage.getItem('jrp.profiles.v1'))[x], n); };
const a = await open('다른번호');
ok('열면 학교·학과·과목이 이어진다', (await p.evaluate(() => document.getElementById('hSchool').textContent)).includes('강일고등학교') && a.programId === 'mechanical' && JSON.stringify(a.chosenSubjects) === JSON.stringify(seed.다른번호.chosenSubjects), a.chosenSubjects);
ok('과정은 진입 학년에 맞는 것으로', !!a.trackId && a.trackId !== 'y2022', a.trackId);
const c = await open('없는학교');
ok('없는 학교 학생도 오류 없이 열린다', c.programId === 'mechanical' && c.chosenSubjects.length === 2, c);
ok('오류 0', !errs.length, errs);
await b.close(); console.log(fail ? `실패 ${fail}` : '모두 통과'); process.exit(fail ? 1 : 0);
