/* ===========================================================
   validate.mjs — data/ 폴더의 JSON이 규칙에 맞는지 검사
   사용법:  node tools/validate.mjs
   (Node.js만 있으면 됩니다. 통과하면 "모두 정상", 아니면 문제 파일과 이유를 알려 줍니다.)
   =========================================================== */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.argv[2] || '.');
const D = p => path.join(ROOT, 'data', p);
const errors = [], warns = [];
const err = (f, m) => errors.push(`❌ ${f} — ${m}`);
const warn = (f, m) => warns.push(`⚠️  ${f} — ${m}`);

function readJSON(rel) {
  const p = D(rel);
  if (!fs.existsSync(p)) { err(rel, '파일이 없습니다'); return null; }
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch (e) { err(rel, 'JSON 문법 오류: ' + e.message); return null; }
}

const CATS = ['공통과목', '일반선택', '진로선택', '융합선택'];
const PLAN_CATS = [...CATS, '전문교과'];
const CORE_AREAS = ['국어', '수학', '영어', '과학', '사회'];

/* ---- PRO 1.3: 출처(provenance) — 출처·기준연도·신뢰도·근거·기록일 ----
   근거(evidence)가 없는 출처는 넣지 않는다. 기준연도를 모르면 null(미기재)로 두고 지어내지 않는다. */
/* '자동 정리' = 공시 문서를 프로그램으로 읽어 옮겼고 원본과 하나씩 대조하지 않은 자료 (tools/import-dash.py) */
const CONFIDENCE = ['공개데이터', '자동 정리', '학교 제공', '공식 문서', '내부 정리', '검색 확인'];
const provStats = { files: 0, unknownYear: [] };
function checkProv(f, prov, label) {
  const at = label ? `provenance.${label}` : 'provenance';
  if (!prov || typeof prov !== 'object') { err(f, `${at}(출처)가 없습니다 — tools/add-provenance.py 참고`); return; }
  provStats.files++;
  if (!prov.source) err(f, `${at}.source(출처)가 비어 있습니다`);
  if (!CONFIDENCE.includes(prov.confidence)) err(f, `${at}.confidence는 ${CONFIDENCE.join('|')} 중 하나여야 합니다 (현재 "${prov.confidence}")`);
  if (!prov.evidence) err(f, `${at}.evidence(근거)가 없습니다 — 근거 없는 출처는 넣지 마세요`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(prov.recordedAt || '')) err(f, `${at}.recordedAt은 YYYY-MM-DD 형식이어야 합니다`);
  if (prov.baseYear === null || prov.baseYear === undefined) provStats.unknownYear.push(`${f}${label ? ' · ' + label : ''}`);
  else if (!Number.isInteger(prov.baseYear) || prov.baseYear < 2015 || prov.baseYear > 2035) err(f, `${at}.baseYear는 2015~2035 사이 정수 또는 null이어야 합니다 (${prov.baseYear})`);
}
const achYears = {};      // 학업성취 기준연도 → 학교들 (연도 혼재 검사)
/* 과목명 표기 흔들림 검사 — 공백·로마숫자·가운뎃점 차이만 있는 서로 다른 표기를 찾는다.
   앱의 판정(normSub)은 이 차이를 흡수하지만, 화면·리포트에는 적힌 그대로 나오므로 공식 과목명으로 통일한다 */
const subjectSpellings = new Map();   // 정규화 키 → Set(원래 표기)
const normSub = s => String(s).replace(/\s+/g, '').replace(/Ⅰ/g, 'I').replace(/Ⅱ/g, 'II').replace(/Ⅲ/g, 'III').replace(/[·ㆍ・]/g, '·');
const noteSub = (name, where) => { if (!name) return; const k = normSub(name); if (!subjectSpellings.has(k)) subjectSpellings.set(k, new Map()); const m = subjectSpellings.get(k); if (!m.has(name)) m.set(name, where); };

/* ---- regions.json ---- */
const regions = readJSON('regions.json');
const schoolPaths = [];
if (regions) {
  if (!Array.isArray(regions.sido)) err('regions.json', "'sido'가 배열이 아닙니다");
  else regions.sido.forEach((sd, i) => {
    if (!sd.name) err('regions.json', `sido[${i}]에 name이 없습니다`);
    (sd.sigungu || []).forEach((sg, j) => {
      if (!sg.name) err('regions.json', `${sd.name} sigungu[${j}]에 name이 없습니다`);
      (sg.schools || []).forEach(sc => {
        if (!sc.schoolId || !sc.name || !sc.path) err('regions.json', `${sd.name} ${sg.name}의 학교 항목에 schoolId/name/path 중 빠진 값이 있습니다`);
        else schoolPaths.push(sc);
      });
    });
  });
}

/* ---- 학교 파일 ---- */
const seenIds = new Set();
for (const entry of schoolPaths) {
  const doc = readJSON(entry.path);
  if (!doc) continue;
  const f = entry.path;
  if (!doc.schoolId) err(f, 'schoolId가 없습니다');
  else if (doc.schoolId !== entry.schoolId) err(f, `schoolId가 regions.json(${entry.schoolId})과 다릅니다: ${doc.schoolId}`);
  if (seenIds.has(doc.schoolId)) err(f, `schoolId가 중복됩니다: ${doc.schoolId}`);
  seenIds.add(doc.schoolId);
  if (!doc.name) err(f, 'name이 없습니다');
  const pv = doc.provenance || {};
  checkProv(f, pv.curriculum, 'curriculum');
  checkProv(f, pv.achievement, 'achievement');
  if (pv.achievement && pv.achievement.baseYear) (achYears[pv.achievement.baseYear] = achYears[pv.achievement.baseYear] || []).push(doc.name);
  (doc.tracks || []).forEach(t => (t.phases || []).forEach(p => (p.options || []).forEach(o => noteSub(o.subject, f))));
  if (!Array.isArray(doc.tracks) || !doc.tracks.length) { err(f, 'tracks(개설 과정)가 비어 있습니다'); continue; }

  doc.tracks.forEach(t => {
    if (!t.trackId || !t.label) err(f, '트랙에 trackId/label이 없습니다');
    if (!Array.isArray(t.phases) || !t.phases.length) { err(f, `${t.label}: phases가 비어 있습니다`); return; }
    t.phases.forEach(p => {
      // grade가 null이면 "학년 공통·학교지정 구간"으로 보고 통과시킨다 (앱은 두 학년 모두에 노출)
      if (p.grade != null && ![2, 3].includes(p.grade)) err(f, `${t.label} / ${p.label}: grade는 2, 3 또는 null이어야 합니다 (${p.grade})`);
      if (p.grade != null && !p.requiredPickCount && !p.open) warn(f, `${t.label} / ${p.label}: requiredPickCount(선택 과목 수)가 없습니다`);
      if (!Array.isArray(p.options) || !p.options.length) { warn(f, `${t.label} / ${p.label}: 개설 과목(options)이 비어 있습니다`); return; }
      p.options.forEach(o => {
        if (!o.subject) err(f, `${p.label}: subject 없는 과목 항목이 있습니다`);
        if (!CATS.includes(o.category)) err(f, `${p.label} / ${o.subject}: category는 ${CATS.join('|')} 중 하나여야 합니다 (현재 "${o.category}")`);
        if (o.credits != null && typeof o.credits !== 'number') err(f, `${p.label} / ${o.subject}: credits는 숫자여야 합니다`);
      });
      const names = p.options.map(o => o.subject);
      const dup = names.filter((n, i) => names.indexOf(n) !== i);
      if (dup.length) warn(f, `${p.label}: 같은 과목이 중복 개설되어 있습니다 — ${[...new Set(dup)].join(', ')}`);
    });
  });

  if (doc.achievement && doc.achievement.byGrade) {
    for (const [g, sems] of Object.entries(doc.achievement.byGrade))
      for (const [sem, areas] of Object.entries(sems))
        for (const [area, v] of Object.entries(areas)) {
          const sum = ['A', 'B', 'C', 'D', 'E'].reduce((s, k) => s + (Number((v.dist || {})[k]) || 0), 0);
          if (sum && Math.abs(sum - 100) > 1.5) warn(f, `학업성취 ${g} ${sem} ${area}: 성취도 분포 합이 ${sum.toFixed(1)}%입니다 (100% 근처여야 함)`);
        }
  }
  if (doc.gradeStats && Object.keys(doc.gradeStats).length) {
    for (const [k, v] of Object.entries(doc.gradeStats))
      if (!v.confidence) warn(f, `gradeStats.${k}: confidence(출처 신뢰도) 표기가 없습니다. 운영자 입력값은 "운영자입력"으로 표시하세요.`);
  }
  if (!Array.isArray(doc.professionalSubjects)) warn(f, 'professionalSubjects는 배열이어야 합니다 (없으면 빈 배열 [])');

  /* 과목 단위 성취 */
  if (doc.subjectAchievement) {
    const rows = doc.subjectAchievement.rows;
    if (!Array.isArray(rows)) err(f, 'subjectAchievement.rows는 배열이어야 합니다');
    else rows.forEach(r => {
      if (!r.subject) err(f, 'subjectAchievement에 subject 없는 항목이 있습니다');
      else if (!['1', '2', '3'].includes(String(r.grade))) warn(f, `과목 성취 "${r.subject}": grade가 1·2·3이 아닙니다 (${r.grade})`);
      ['sem1', 'sem2'].forEach(k => {
        const v = r[k]; if (!v) return;
        if (v.avg != null && (v.avg < 0 || v.avg > 100)) err(f, `과목 성취 "${r.subject}" ${k}: 원점수평균이 0~100 범위를 벗어납니다 (${v.avg})`);
        ['A', 'B'].forEach(g => { if (v[g] != null && (v[g] < 0 || v[g] > 100)) err(f, `과목 성취 "${r.subject}" ${k}: ${g}비율이 0~100 범위를 벗어납니다`); });
      });
    });
  }

  /* 참조 바스켓 비교축 지표 */
  if (doc.metrics) {
    const m = doc.metrics;
    if (!m.byArea || typeof m.byArea !== 'object') err(f, 'metrics.byArea가 객체가 아닙니다');
    else CORE_AREAS.forEach(k => { if (!m.byArea[k]) warn(f, `metrics.byArea에 "${k}" 교과가 없어 참조 바스켓 비교에서 빠집니다`); });
    if (m.coreAvg == null) warn(f, 'metrics.coreAvg가 없어 종합 비교가 표시되지 않습니다');
  } else warn(f, 'metrics가 없어 참조 바스켓 비교를 할 수 없습니다 (비교 화면에 "미입력"으로 표시됨)');

  /* 학점배당표 */
  if (doc.creditPlan) {
    const cp = doc.creditPlan;
    if (!cp.source) warn(f, 'creditPlan.source(출처)가 없습니다');
    Object.entries(cp.byGrade || {}).forEach(([g, arr]) => (arr || []).forEach(x => {
      if (!x.subject) err(f, `creditPlan ${g}학년: subject 없는 항목이 있습니다`);
      if (!PLAN_CATS.includes(x.category)) err(f, `creditPlan ${g}학년 "${x.subject}": category는 ${PLAN_CATS.join('|')} 중 하나여야 합니다 (현재 "${x.category}")`);
    }));
  }
}

/* ---- 계열 ---- */
const midx = readJSON('majors/index.json');
if (midx) {
  if (!Array.isArray(midx.majors)) err('majors/index.json', "'majors'가 배열이 아닙니다");
  else midx.majors.forEach(m => {
    const doc = readJSON(m.path);
    if (!doc) return;
    if (doc.majorId !== m.majorId) err(m.path, `majorId가 index.json(${m.majorId})과 다릅니다`);
    if (!Array.isArray(doc.recommendedSubjects) || !doc.recommendedSubjects.length) err(m.path, 'recommendedSubjects가 비어 있습니다');
    /* roadmap 은 세부 학과를 고르지 않았을 때만 쓰는 예비 화면 — 학과가 있으면 비어 있어도 된다(학기 배치를 지어내지 않음) */
    const hasPrograms = ((readJSON('programs/index.json') || {}).programs || []).some(p => p.majorId === m.majorId);
    if ((!doc.roadmap || !Object.keys(doc.roadmap).length) && !hasPrograms) warn(m.path, 'roadmap이 비어 있습니다');
    if (!Array.isArray(doc.diagnosisKeywords) || !doc.diagnosisKeywords.length) warn(m.path, 'diagnosisKeywords가 비어 있어 생기부 진단의 진로역량 판정이 약해집니다');
  });
}

/* ---- 탐구 자료 (환각 방지 점검) ---- */
const res = readJSON('research/subjects.json');
if (res) {
  if (!res.subjects || typeof res.subjects !== 'object') err('research/subjects.json', "'subjects'가 객체가 아닙니다");
  else for (const [subject, v] of Object.entries(res.subjects)) {
    const f = `research/subjects.json (${subject})`;
    if (!Array.isArray(v.topics) || !v.topics.length) warn(f, '탐구 주제가 없습니다');
    (v.books || []).forEach(b => {
      if (!b.t || !b.a) err(f, `도서 항목에 제목(t)/저자(a)가 빠졌습니다: ${JSON.stringify(b)}`);
      else if (!b.p) warn(f, `도서 "${b.t}": 출판사(p)가 없어 실재 확인이 어렵습니다`);
    });
    (v.papers || []).forEach(p => {
      if (!p.t) err(f, '논문 항목에 제목(t)이 없습니다');
      else if (!p.u && !p.s) warn(f, `논문 "${p.t}": 검색 경로(s) 또는 링크(u)가 없습니다. 확인 불가능한 자료는 넣지 마세요.`);
    });
  }
}

/* ---- 참조 바스켓 ---- */
const ref = readJSON('reference-groups.json');
if (ref) {
  if (!Array.isArray(ref.groups) || !ref.groups.length) err('reference-groups.json', 'groups가 비어 있습니다');
  else ref.groups.forEach(g => {
    const f = `reference-groups.json (${g.label || g.groupId})`;
    if (!g.schoolType) err(f, 'schoolType이 없습니다 (일반고/자사고 등)');
    if (!Array.isArray(g.members) || !g.members.length) warn(f, '참조군 구성 학교(members)가 비어 있습니다');
    CORE_AREAS.forEach(k => { if (!(g.byArea || {})[k]) err(f, `byArea에 "${k}" 교과가 없습니다`); });
    if (g.coreAvg == null) warn(f, 'coreAvg가 없습니다');
  });
}

/* ---- 학과 (탐구 주제 풀) ---- */
const pidx = readJSON('programs/index.json');
if (pidx) {
  const majorIds = new Set(((midx && midx.majors) || []).map(m => m.majorId));
  (pidx.programs || []).forEach(p => {
    const doc = readJSON(p.path);
    if (!doc) return;
    const f = p.path;
    if (doc.programId !== p.programId) err(f, `programId가 index.json(${p.programId})과 다릅니다`);
    if (doc.majorId && !majorIds.has(doc.majorId)) err(f, `majorId "${doc.majorId}"에 해당하는 계열이 data/majors에 없습니다`);
    const pools = doc.topicPools || {};
    if (!Object.keys(pools).length) err(f, 'topicPools가 비어 있습니다');
    Object.entries(pools).forEach(([area, arr]) => (arr || []).forEach(t => {
      ['title', 'background', 'question', 'output', 'setuk', 'extend'].forEach(k => {
        if (!t[k]) err(f, `${area} 영역 주제 "${t.title || '(제목없음)'}": ${k} 항목이 비어 있습니다`);
      });
      if (!Array.isArray(t.method) || !t.method.length) err(f, `${area} 영역 주제 "${t.title}": method(탐구 방법 단계)가 비어 있습니다`);
    }));
    if (!Array.isArray(doc.focusAreas) || !doc.focusAreas.length)
      err(f, 'focusAreas가 비어 있습니다 — 계열이 뒤섞이지 않게 하는 필수 항목입니다');
    const total = Object.values(pools).reduce((n, a) => n + (a || []).length, 0);
    if (total < 8) warn(f, `탐구 주제가 ${total}개뿐입니다. 학생이 보통 8~12과목을 고르므로 12개 이상을 권합니다`);
    (doc.areaMap ? Object.keys(doc.areaMap) : []).forEach(a => {
      if (!pools[a]) warn(f, `areaMap의 "${a}" 영역에 대응하는 topicPools가 없습니다`);
    });
    /* P5: 과목 근거 — 있으면 대학·문서·쪽·내용이 모두 있어야 한다 */
    (doc.subjectBasis || []).forEach((b, i) => {
      ['univ', 'doc', 'page', 'note'].forEach(k => { if (!b[k]) err(f, `subjectBasis[${i}].${k}가 비어 있습니다`); });
    });
    (doc.resources || []).forEach(rr => {
      if (!rr.title || !rr.author) err(f, `자료 항목에 제목/저자가 빠졌습니다: ${JSON.stringify(rr).slice(0, 60)}`);
      else if (!rr.find) warn(f, `자료 "${rr.title}": 찾는 법(find)이 없어 실재 확인이 어렵습니다`);
    });
  });
}

/* ---- 고급·심화 과목과 공동교육과정 안내 (PRO 2.5) ---- */
const adv = readJSON('advanced.json');
if (adv) {
  const f = 'advanced.json', names = new Set((adv.subjects || []).map(s => s.name)), sido = ((regions && regions.sido) || []).map(s => s.name);
  const progIds = ((pidx && pidx.programs) || []).map(p => p.programId), majIds = ((midx && midx.majors) || []).map(m => m.majorId);
  (adv.subjects || []).forEach(s => {
    if (!(adv.tiers || {})[s.tier]) err(f, `"${s.name}": 구분 "${s.tier}"이(가) tiers에 없습니다`);
    ['must', 'should', 'next'].forEach(k => { if (!Array.isArray(s[k])) err(f, `"${s.name}": ${k}는 배열이어야 합니다`); });
    if (s.topics && !(s.units || []).length) err(f, `"${s.name}": 전용 주제가 있으면 배우는 내용(units)도 있어야 합니다`);
    (s.topics || []).forEach(t => {
      ['title', 'background', 'question', 'method', 'output', 'setuk', 'extend', 'codes', 'fit'].forEach(k => { if (!t[k] || !t[k].length) err(f, `"${s.name}" 주제 "${t.title}": ${k} 항목이 비어 있습니다`); });
      (t.codes || []).forEach(c => { if (!c.startsWith(s.code)) err(f, `"${s.name}" 주제 "${t.title}": 성취기준 ${c}는 이 과목 것이 아닙니다`); });
      (t.fit || []).forEach(x => { if (!progIds.includes(x) && !majIds.includes(x)) err(f, `"${s.name}" 주제 "${t.title}": fit의 "${x}"은(는) 없는 학과·계열입니다`); });
    });
  });
  [['programs', progIds], ['majors', majIds]].forEach(([k, ids]) => Object.entries(adv[k] || {}).forEach(([id, l]) => {
    if (!ids.includes(id)) err(f, `${k}의 "${id}"은(는) 없는 학과·계열입니다`);
    l.forEach(n => { if (!names.has(n)) err(f, `${k}.${id}: "${n}"이(가) subjects에 없습니다`); });
  }));
  if (!(adv.national || []).length) err(f, 'national(전국 안내 누리집)이 없습니다');
  sido.forEach(n => { if (!(adv.regions || {})[n]) err(f, `${n}: regions에 없습니다 (확인된 누리집이 없으면 빈 배열)`); });
}

/* ---- PRO 1.3: 파일 단위 출처 ---- */
[['regions.json', regions], ['reference-groups.json', ref], ['research/subjects.json', res], ['majors/index.json', midx], ['programs/index.json', pidx],
 ['snu-analysis.json', readJSON('snu-analysis.json')], ['subject-map-2015.json', readJSON('subject-map-2015.json')], ['advanced.json', adv]]
  .forEach(([f, d]) => { if (d) checkProv(f, d.provenance); });
if (midx) (midx.majors || []).forEach(m => { const d = readJSON(m.path); if (d) (d.recommendedSubjects || []).forEach(x => String(x).split(/\s*(?:또는|\/)\s*/).forEach(n => noteSub(n.replace(/\(.*?\)/g, '').trim(), m.path))); });
if (pidx) (pidx.programs || []).forEach(p => { const d = readJSON(p.path); if (d) [...(d.coreSubjects || []), ...(d.recommendedSubjects || [])].forEach(x => String(x).split(/\s*(?:또는|\/)\s*/).forEach(n => noteSub(n.replace(/\(.*?\)/g, '').trim(), p.path))); });

/* 연도 혼재 — 학교끼리 다른 해의 학업성취를 나란히 비교하면 오해가 생긴다 */
const yrs = Object.keys(achYears);
if (yrs.length > 1) warn('schools/*', `학업성취 기준연도가 섞여 있습니다 — ${yrs.map(y => `${y}학년도 ${achYears[y].length}곳`).join(', ')}. 학교 비교 화면에 연도를 함께 보여야 합니다`);
/* 과목명 표기 흔들림 */
for (const [, m] of subjectSpellings) if (m.size > 1)
  warn('과목명', `같은 과목으로 보이는 표기가 ${m.size}가지입니다 — ${[...m.entries()].map(([n, w]) => `"${n}"(${w})`).join(' / ')}. 화면·리포트에 다르게 보이므로 공식 과목명(교육부 고시)으로 통일하세요`);

/* ---- 성취도별 분포비율 전국 기준 ---- */
const bench = readJSON('dist-benchmark.json');
if (bench) {
  const f = 'dist-benchmark.json', asc = q => Array.isArray(q) && q.length === 3 && q[0] <= q[1] && q[1] <= q[2] && q[0] >= 0 && q[2] <= 100;
  Object.entries({ ...bench.pool, ...bench.subjects }).forEach(([k, v]) => {
    if (!/^20(15|22)\|/.test(k) || ![3, 5].includes(v.levels) || !asc(v.A) || (v.levels === 5 && !asc(v.E))) err(f, `"${k}": 값이 올바르지 않습니다`); });
}

/* ---- 대학별 성취도 반영 방식 ---- */
const univ = readJSON('univ-achievement.json');
if (univ) (univ.items || []).forEach(x => { const f = 'univ-achievement.json';
  ['univ', 'year', 'name', 'text', 'source', 'url'].forEach(k => { if (!x[k]) err(f, `${x.univ || '(대학 없음)'}: ${k} 항목이 비어 있습니다`); });
  if (!['정성', '정량'].includes(x.type) || typeof x.usesDist !== 'boolean' || !(x.curr || []).length) err(f, `${x.univ}: type·usesDist·curr 값이 올바르지 않습니다`); });

/* ---- 대학별 서류평가 기준 ---- */
const udoc = readJSON('univ-docs.json');
if (udoc) {
  const f = 'univ-docs.json';
  await import('../assets/js/univ.js');
  const known = new Set(globalThis.UnivDocs.SIGNALS), ids = new Set();
  (udoc.universities || []).forEach(u => {
    if (ids.has(u.univId)) err(f, `univId "${u.univId}"이(가) 겹칩니다`); ids.add(u.univId);
    [u.rubric, u.plan2028].forEach(x => { if (!x || !x.title || !/^https:/.test(x.url || '')) err(f, `${u.name}: 출처의 제목이나 주소가 없습니다`); });
    if (!(u.rubric || {}).year || !(u.plan2028 || {}).text) err(f, `${u.name}: 기준 학년도나 2028 안내가 없습니다`);
    (u.tracks || []).forEach(t => {
      const n = `${u.name} ${t.name}`, sum = l => l.reduce((a, x) => a + (x.weight || 0), 0);
      if (t.disclosed ? sum(t.axes) !== 100 : t.axes.some(a => a.weight != null)) err(f, `${n}: 요소 비율의 합이 100이 아니거나, 비공개인데 비율이 적혀 있습니다`);
      t.axes.forEach(a => {
        if (a.items.some(i => i.weight != null) && sum(a.items) !== a.weight) err(f, `${n} ${a.name}: 항목 비율의 합이 ${a.weight}이(가) 아닙니다`);
        a.items.forEach(i => i.sig.forEach(k => { if (!known.has(k)) err(f, `${n} ${i.name}: "${k}"은(는) 없는 신호입니다`); }));
      });
    });
  });
}

/* ---- 결과 ---- */
console.log(`\n검사 대상: 학교 ${schoolPaths.length}곳 · 계열 ${midx ? (midx.majors || []).length : 0}개 · 학과 ${pidx ? (pidx.programs || []).length : 0}개 · 탐구과목 ${res && res.subjects ? Object.keys(res.subjects).length : 0}개 · 참조군 ${ref ? (ref.groups || []).length : 0}개\n`);
/* ---- 학생이 고를 학점 ---- */
schoolPaths.forEach(s => { const d = readJSON(s.path); ((d && d.tracks) || []).forEach(t => Object.entries(t.choiceCredits || {}).forEach(([g, c]) => {
  if (!['2', '3'].includes(g) || !Array.isArray(c) || c.length !== 2 || !c.every(x => x > 0 && x <= 32)) err(s.path, `${t.label}: choiceCredits는 {"2": [1학기 학점, 2학기 학점]} 꼴이어야 합니다`); })); });

/* ---- 결과 ---- */
console.log(`\n검사 대상: 학교 ${schoolPaths.length}곳 · 계열 ${midx ? (midx.majors || []).length : 0}개 · 학과 ${pidx ? (pidx.programs || []).length : 0}개 · 탐구과목 ${res && res.subjects ? Object.keys(res.subjects).length : 0}개 · 참조군 ${ref ? (ref.groups || []).length : 0}개\n`);
console.log(`출처: ${provStats.files}건 기록 · 기준연도 미기재 ${provStats.unknownYear.length}건 (근거가 없어 비워 둔 것 — 오류 아님)`);
warns.forEach(w => console.log(w));
errors.forEach(e => console.log(e));
if (!errors.length && !warns.length) console.log('✅ 모두 정상입니다.');
else console.log(`\n오류 ${errors.length}건 / 경고 ${warns.length}건 — 오류는 반드시 고쳐야 하고, 경고는 확인이 필요한 안내입니다(빈 데이터·표기 흔들림·연도 혼재).`);
process.exit(errors.length ? 1 : 0);
