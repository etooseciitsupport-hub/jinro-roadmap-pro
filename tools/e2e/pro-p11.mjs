/* PRO 2.7 점검 — 원본 v8.6에서 가져온 기능 가운데 PRO 구조에 맞춰 새로 쓴 부분 (학생 이름·기록은 지어낸 보기)
   ① 학교 줄임말·지역 검색  ② 고르는 방법 안내(과목 수·한 교과 최대·희망 학과 과목을 다 고를 수 있는지·학점만 적힌 학교)
   ③ 생기부를 읽을 교육과정 전환  ④ 학교 편제에 없는 학생부 과목을 '학생부 확인'으로 구분하고 이어하기에도 남기기
   ⑤ 이름·주소 가리기  ⑥ 휴대폰 폭·콘솔 오류
   실행: node tools/e2e/pro-p11.mjs */
import { chromium, E2E } from './_env.mjs';
import fs from 'node:fs';
import path from 'node:path';

const browser = await chromium.launch({});
const page = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
const errs = []; let fail = 0;
page.on('pageerror', e => errs.push(e.message));
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
page.on('dialog', d => d.accept());
const ok = (name, cond, extra) => { if (!cond) fail++; console.log((cond ? '✅ ' : '❌ ') + name + (cond || !extra ? '' : ' — ' + extra)); };
const step = s => page.evaluate(x => document.querySelector(`#steps button[data-step=${x}]`).click(), s);
const hits = async q => { await page.fill('#schoolSearch', q); await page.waitForTimeout(250); return page.locator('#acList button').allInnerTexts(); };
const choose = async name => { await page.fill('#schoolSearch', name); await page.waitForTimeout(250); await page.locator('#acList button', { hasText: name }).first().click(); await page.waitForTimeout(500); };

await page.goto(E2E.BASE, { waitUntil: 'networkidle' });
await page.click('#entrySeg button[data-entry="2"]');
await page.check('#nameConsent'); await page.fill('#nameInput', '보기학생'); await page.click('#toSchool'); await page.waitForTimeout(300);

/* ① 검색 */
const abbr = await hits('경기여고'), region = await hits('강남구'), both = await hits('강남구 경기');
ok('줄임말로 찾기', abbr[0].startsWith('경기여자고등학교'), abbr.slice(0, 3).join(' / '));
ok('지역으로 찾기', region.length > 5 && region.filter(x => x.includes('·')).every(x => x.includes('강남구')), region.slice(0, 3).join(' / '));
ok('지역과 이름을 함께', both.some(x => x.startsWith('경기고')) && !both.some(x => /수원|성남/.test(x)), both.slice(0, 4).join(' / '));
ok('없는 이름', (await hits('없는학교이름'))[0].includes('일치하는 학교가 없습니다'));

/* ② 고르는 방법 — 화면의 숫자를 학교 파일에서 따로 계산한 값과 맞춰 본다 */
const files = [];
const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.json') && files.push(path.join(d, e.name)));
walk(path.join(E2E.ROOT, 'data/schools'));
// fault-and-print가 잠시 만드는 깨진 시험 파일은 건너뛴다(동시에 돌릴 때)
const docs = files.filter(f => !/broken/.test(f)).map(f => JSON.parse(fs.readFileSync(f, 'utf8')));
const once = d => docs.filter(x => x.name.includes(d.name)).length === 1;
const full = docs.find(d => once(d) && d.tracks.length === 1 && !d.tracks[0].cohort && [[1], [2], [1, 2]].every(s => d.tracks[0].phases.some(p => p.grade === 3 && p.requiredPickCount && JSON.stringify(p.semesters) === JSON.stringify(s))) && Object.values(d.tracks[0].pickInfo || {}).every(x => x === 'full'));
await choose(full.name);
const guide = await page.innerText('#pickGuide');
const sum = (g, s) => full.tracks[0].phases.filter(p => p.grade === g && p.requiredPickCount && JSON.stringify(p.semesters) === JSON.stringify(s)).reduce((n, p) => n + p.requiredPickCount, 0);
ok('학기별 고르는 과목 수', [[2, [1], '1학기'], [2, [2], '2학기'], [3, [1], '1학기'], [3, [2], '2학기'], [3, [1, 2], '1년 과목']].every(([g, s, n]) => guide.split('\n').some(l => l.startsWith(g + '학년') && l.includes(`${n} ${sum(g, s)}과목`))), guide.slice(0, 300));
ok('한 교과로 채울 때의 최대', /과학 \d+과목/.test(guide));
ok('학과를 고르기 전에는 판단하지 않음', !guide.includes('핵심·권장 과목'));
const credit = docs.find(d => once(d) && d.tracks.length === 1 && d.tracks[0].choiceCredits && !d.tracks[0].phases.some(p => p.requiredPickCount));
await choose(credit.name);
const cg = await page.innerText('#pickGuide'), [g0, c0] = Object.entries(credit.tracks[0].choiceCredits)[0];
ok('학점만 적힌 학교', cg.includes(`${g0}학년 1학기 ${c0[0]}학점 · 2학기 ${c0[1]}학점`), credit.name + ' ' + cg.slice(0, 200));
const none = docs.find(d => once(d) && d.tracks.length === 1 && !d.tracks[0].choiceCredits && !d.tracks[0].phases.some(p => p.requiredPickCount));
await choose(none.name);
ok('모르면 모른다고 알림', (await page.innerText('#pickGuide')).includes('확인하지 못했습니다'), none.name);
const rule = docs.find(d => once(d) && d.tracks.length === 1 && (d.tracks[0].rules || []).length);
await choose(rule.name);
ok('우리 학교 선택 규칙', (await page.innerText('#currGrid')).includes(rule.tracks[0].rules[0]), rule.name);

/* 희망 학과 과목을 다 고를 수 있는지 — 모든 조합을 따져 본 답과 같아야 한다 */
await choose(full.name);
await step('major'); await page.click('#fields .field[data-id="eng"]'); await page.waitForTimeout(400);
await page.click('#progGrid .progcard:not(.soon)'); await page.waitForTimeout(500);
await step('school'); await page.waitForTimeout(200);
const fit = await page.innerText('#pickGuide');
const core = await page.evaluate(() => [...JinroHost.S.program.coreSubjects]);
ok('학과를 고르면 핵심·권장 과목을 판단', /핵심·권장 과목/.test(fit) && /모두 함께 고를 수 있습니다|전부 고를 수는 없습니다/.test(fit) && core.some(x => fit.includes(x)), fit.slice(0, 400));
await page.addStyleTag({ content: '#banners{display:none!important}' });
await page.locator('#pickGuide').screenshot({ path: E2E.SHOTS + '/p11-guide.png' });

/* ③ 교육과정 전환 */
const on = () => page.innerText('#currSeg button.on');
ok('처음에는 학교 과정(2022)을 따름', await on() === '2022 개정');
const before = await page.evaluate(() => [...JinroHost.S.selected].length);
await page.click('#currSeg button[data-curr="2015"]');
ok('2015로 바꿔도 고른 과목은 그대로', await on() === '2015 개정' && await page.evaluate(() => [...JinroHost.S.selected].length) === before && (await page.innerText('#currNote')).includes('표준편차'));
await step('design'); await page.waitForTimeout(200);
ok('고급 과목 추천은 학교 과정을 따름', !(await page.innerText('#advRec')).includes('2015 개정 과정에는 적용하지 않습니다'));
const two = docs.find(d => once(d) && d.tracks.some(t => t.curriculum === '2015') && d.tracks.some(t => t.curriculum === '2022'));
if (two) {
  await step('school'); await choose(two.name);
  await page.click('#currSeg button[data-curr="2015"]'); await page.waitForTimeout(200);
  ok('2015 과정이 있는 학교는 편제도 함께 바뀜', await page.evaluate(() => JinroHost.S.track.curriculum) === '2015', two.name);
  await page.click('#currSeg button[data-curr="2022"]'); await page.waitForTimeout(200);
  ok('다시 2022로', await page.evaluate(() => JinroHost.S.track.curriculum) === '2022' && await on() === '2022 개정');
}

/* ④ 학생부 확인 과목  ⑤ 이름 가리기 */
await step('school'); await choose(full.name);
await page.click('#toRecordFromSchool'); await page.check('#cAgree'); await page.check('#cGuardian'); await page.click('#consentBtn');
await page.fill('#recText', `성명 : 홍길순  주소 : 서울특별시 강남구 가상로 12
담임성명 김보기
세부능력 및 특기사항
(2학년) (1학기)
「물리학」 단진자의 주기를 측정하는 실험을 설계하고 오차의 원인을 분석함.
「로봇 제어 탐구」 센서 값을 읽어 모터를 제어하는 과정을 스스로 설계함.
행동특성 및 종합의견
1 성실하고 배려심이 깊어 친구에게 수학 문제를 설명해 줌.`);
const masks = await page.evaluate(l => l.map(x => Record.mask(x)), ['성명 홍길순 성별 여', '1학년 3반 12번 홍길순', '담임 김보기', '도로명주소: 부산광역시 해운대구 가상로 5', '주소 경기도 성남시 가상로 5', '(신청인 : 홍길순)', '반 7 번호 19 이름 홍길순']);
ok('여러 표기의 이름·주소를 가림', masks.every(x => !/홍길순|김보기|가상로/.test(x)), masks.join(' / '));
const keep = ['주소 체계를 조사하고 이름의 유래를 탐구함.', '담임 교사와 협력하여 성명서를 작성함.', '1학년 3반 12번 문제를 풀고 설명함.'];
ok('기록 문장은 그대로 둠', JSON.stringify(await page.evaluate(l => l.map(x => Record.mask(x)), keep)) === JSON.stringify(keep));
await page.click('#analyzeBtn'); await page.waitForTimeout(900);
const st = () => page.evaluate(() => ({ rec: [...JinroHost.S.fromRecord], man: [...JinroHost.S.manual], sel: [...JinroHost.S.selected] }));
const a = await st();
ok('편제에 없는 학생부 과목은 따로 담음', a.rec.some(x => x.includes('로봇')) && !a.man.some(x => x.includes('로봇')), JSON.stringify(a));
const stored = await page.evaluate(() => JSON.stringify(localStorage));
ok('이름·주소·담임이 저장되지 않음', !/홍길순|가상로|김보기/.test(stored));
await step('design'); await page.waitForTimeout(300);
ok('과목 화면에 학생부 확인 표시', /학생부에서 확인된 이수 과목/.test(await page.innerText('#p-design')));
await step('home'); await page.waitForTimeout(300);
ok('로드맵에서 이수한 과목으로 보임', await page.locator('.hcol.past', { hasText: '로봇' }).count() === 1);
await step('report'); await page.waitForTimeout(500);
ok('리포트에 출처 구분', /로봇 제어 탐구[^\n]*(\n[^\n]*){0,8}학생부에서 확인/.test(await page.innerText('#report')));
await page.reload({ waitUntil: 'networkidle' });
await page.selectOption('#profileSel', '보기학생'); await page.click('#loadBtn'); await page.waitForTimeout(1200);
const b = await st();
ok('이어하기 뒤에도 구분이 남음', JSON.stringify(b.rec) === JSON.stringify(a.rec) && JSON.stringify(b.man) === JSON.stringify(a.man), JSON.stringify(b));

/* ⑥ 휴대폰 폭 */
await page.setViewportSize({ width: 375, height: 800 });
for (const s of ['school', 'record', 'design', 'report']) {
  await step(s); await page.waitForTimeout(300);
  ok(`휴대폰 폭에서 넘치지 않음 (${s})`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
}
ok('콘솔 오류 없음', !errs.length, errs.slice(0, 3).join(' | '));
await browser.close();
console.log(fail ? `실패 ${fail}건` : '모두 통과');
process.exit(fail ? 1 : 0);
