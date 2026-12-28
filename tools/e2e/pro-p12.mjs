/* 상담 리포트 모양과 내용 점검 — 원본 v8.6의 표·색·쪽 나눔이 화면, 어두운 화면, 인쇄, 휴대폰에서 유지되는지 본다
   실행: node tools/e2e/pro-p12.mjs */
import { chromium, E2E } from './_env.mjs';
const b = await chromium.launch({}); let fail = 0;
const ok = (n, c, x) => { if (!c) fail++; console.log((c ? '✅ ' : '❌ ') + n + (c || x === undefined ? '' : ' — ' + JSON.stringify(x))); };
async function report(width) {
  const p = await b.newPage({ viewport: { width, height: 900 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(E2E.BASE, { waitUntil: 'networkidle' });
  const step = s => p.evaluate(x => document.querySelector(`#steps button[data-step=${x}]`).click(), s);
  await p.click('#entrySeg button[data-entry="2"]'); await p.check('#nameConsent'); await p.fill('#nameInput', '보기학생'); await p.click('#toSchool');
  await p.fill('#schoolSearch', '강남구 경기고'); await p.waitForTimeout(400); await p.locator('#acList button').first().click(); await p.waitForTimeout(600);
  await step('major'); await p.click('#fields .field[data-id="eng"]'); await p.waitForTimeout(300); await p.click('#progGrid .progcard:not(.soon)'); await p.waitForTimeout(500);
  await step('design'); await p.waitForTimeout(500); await step('report'); await p.waitForTimeout(600);
  return { p, errs };
}
const look = p => p.evaluate(() => {
  const q = s => document.querySelector('#report ' + s), c = (s, k) => { const e = q(s); return e && getComputedStyle(e)[k]; };
  return { bg: getComputedStyle(document.querySelector('#report')).backgroundColor, ink: c('p', 'color'), h2: c('h2', 'borderBottomColor'), head: c('thead th', 'backgroundColor'), sum: c('tr.sum td', 'backgroundColor') };
});
await Promise.all([(async () => {
  const { p, errs } = await report(1200), t = await p.innerText('#report'), v = await look(p);
  ok('학교 비교표에 차이와 판정이 있다', ['일반고 대비', '자사고 대비', '판정'].every(x => t.includes(x)) && /[+-]\d+\.\d/.test(t) && await p.locator('#report .vb.bad, #report .vb.good, #report .vb.same').count() >= 6);
  ok('편제표에 있는 고급 과목을 전문교과로 적는다', /전문교과·심화과목: .*고급 대수/.test(t) && !t.includes('개설이 확인되지 않습니다'));
  ok('앞으로 이수할 과목에 학년과 출처', t.includes('앞으로 이수할 과목 (설계)') && t.includes('학교 편제에서 선택') && /[23]학년/.test(t));
  ok('화면 이름은 PRO 것', !/STEP \d/.test(t), (t.match(/.{10}STEP \d/) || [])[0]);
  ok('갈색 머리칸·금색 밑줄·금색 종합 줄', v.head === 'rgb(74, 53, 42)' && v.h2 === 'rgb(180, 135, 58)' && v.sum === 'rgb(243, 234, 217)', v);
  await p.evaluate(() => document.body.classList.remove('light', 'gray')); const d = await look(p);
  ok('어두운 화면에서도 흰 종이에 짙은 글씨', d.bg === 'rgb(255, 255, 255)' && d.ink === 'rgb(35, 31, 27)', d);
  await p.emulateMedia({ media: 'print' }); const pr = await look(p);
  ok('인쇄에도 같은 색', pr.head === v.head && pr.sum === v.sum && pr.h2 === v.h2, pr);
  ok('인쇄에 불러오는 중 문구가 없다', !(await p.locator('.booting-msg').isVisible()));
  ok('PC 오류 0', !errs.length, errs);
})(), (async () => {
  const { p, errs } = await report(375);
  ok('휴대폰 화면이 옆으로 넘치지 않는다', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  ok('휴대폰 표의 칸이 한 글자 폭으로 쪼개지지 않는다', await p.evaluate(() => [...document.querySelectorAll('#report table:not(.snu-dtbl):not(.front-id) td')].filter(e => e.offsetWidth && e.offsetWidth < 60).length === 0));
  ok('휴대폰 오류 0', !errs.length, errs);
})()]);
await b.close(); console.log(fail ? `실패 ${fail}` : '모두 통과'); process.exit(fail ? 1 : 0);
