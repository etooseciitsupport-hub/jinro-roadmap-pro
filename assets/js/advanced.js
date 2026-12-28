/* ===========================================================
   advanced.js — 고급·심화 과목 구분과 공동교육과정 추천 (계산만, 화면은 app.js)
   과목 목록·먼저 들을 과목·학과별 추천·시도별 신청 누리집은 data/advanced.json 에 있다.
   과목이나 링크를 바꿀 때 이 파일은 건드리지 않는다.
   =========================================================== */
(function (global) {
  'use strict';
  let D = null, INDEX = new Map();

  /* 편제표에는 '(공동)고급 화학', '[온라인 공동교육과정] 고급 화학', '★ 심화 수학Ⅰ' 처럼 적힌 곳이 있다 */
  const RX_JOINT = /공동|온라인/;
  const strip = x => String(x || '').replace(/\[[^\]]*\]|\([^)]*\)|[★☆*]/g, '');
  const norm = x => strip(x).replace(/\s/g, '').replace(/[·ㆍ]/g, '')
    .replace(/[ⅠⅡⅢ]/g, m => ({ 'Ⅰ': 'I', 'Ⅱ': 'II', 'Ⅲ': 'III' }[m]));

  function setData(d) {
    D = d && Array.isArray(d.subjects) ? d : null;
    INDEX = new Map();
    if (!D) return;
    D.subjects.forEach(s => INDEX.set(norm(s.name), s));
    D.subjects.forEach(s => (s.old || []).forEach(o => { if (!INDEX.has(norm(o))) INDEX.set(norm(o), s); }));
  }
  const find = name => INDEX.get(norm(name)) || null;

  /* 목록에 없는 이름(AP, 2015 개정 전문교과, 학교 자체 과목)은 과목명으로만 가른다 */
  function tierOf(name) {
    const s = find(name);
    if (s) return s.tier;
    const n = strip(name).trim();
    if (/탐구 ?실험|체육|실기|드로잉|조리|영화|전공어/.test(n)) return null;
    if (/^(고급|전문) ?(수학|대수|미적|기하|물리|화학|생명|지구)|^AP|\(AP\)|^심화 ?(수학|물리|화학|생명|지구|미분)|선형대수|유기화학|현대 물리학/.test(String(name).trim())) return '고급';
    if (/실험[ⅠⅡI]*$|과제 ?연구/.test(n)) return '실험·연구';
    if (/^심화 ?(국어|영어|독일어|중국어|일본어|프랑스어|스페인어|러시아어)/.test(n)) return '심화';
    return null;
  }

  /* 이 학교에서 그 과목을 들을 수 있는가 (이름이 같은 과목만)
     offered 편제에 있음 · joint 학교가 공동교육과정으로 표시 · ran 성적 공시에 운영 기록
     unknown 과목표가 일부뿐이거나 없음 · none 편제에 없음
     opt: { lack 3학년 과목표가 부족함, fixed 모두 듣는 과목 이름들, entry 준비 학년 } */
  function statusOf(name, school, track, opt) {
    const n = norm(name), o = opt || {}, hits = [];
    ((track && track.phases) || []).forEach(p => (p.options || []).forEach(x => {
      if (norm(x.subject) === n) hits.push({ state: RX_JOINT.test(x.subject) ? 'joint' : 'offered', subject: x.subject, grade: p.grade, credits: x.credits || null });
    }));
    /* 두 학년에 다 열리면 지금 고를 수 있는 학년 것을 쓴다 */
    if (hits.length) return (o.entry === 3 && hits.find(h => h.grade !== 2)) || hits[0];
    const fx = (o.fixed || []).find(x => norm(x) === n);
    if (fx) return { state: 'offered', subject: fx, fixed: true };
    const rows = ((school && school.subjectAchievement) || {}).rows || [];
    const r = rows.find(x => norm(x.subject) === n);
    if (r) return { state: 'ran', subject: r.subject, grade: Number(r.grade), credits: r.credits || null };
    /* 2015 개정 때 이어지는 과목을 운영했으면 새 과목도 열 가능성이 있다 (고급 수학Ⅰ → 고급 대수) */
    const olds = ((find(name) || {}).old || []).map(norm), old = rows.find(x => olds.includes(norm(x.subject)));
    if (old) return { state: 'ran', old: true, subject: old.subject, grade: Number(old.grade), credits: old.credits || null };
    return { state: o.lack ? 'unknown' : 'none' };
  }

  /* 진로에 맞는 고급·심화 과목. 학과 목록이 없으면 계열 목록을 쓰고, 어느 쪽인지 basisOf 로 밝힌다 */
  const basisOf = (programId, majorId) => !D ? null : programId && D.programs[programId] ? 'program' : majorId && D.majors[majorId] ? 'major' : null;
  function recommend(programId, majorId) {
    const b = basisOf(programId, majorId);
    return !b ? [] : (b === 'program' ? D.programs[programId] : D.majors[majorId]).map(find).filter(Boolean);
  }
  /* 과목 전용 탐구 주제 — 학과에 맞는 것, 계열에 맞는 것, 나머지 순.
     성취기준 코드가 붙어 있으므로 이름이 같은 2022 개정 과목에만 쓴다 */
  function topicsFor(name, programId, majorId) {
    const s = find(name), l = s && norm(s.name) === norm(name) && s.topics || [];
    const w = t => t.fit.includes(programId) ? 0 : t.fit.includes(majorId) ? 1 : 2;
    return l.map((t, i) => [w(t), i, t]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
  }
  /* 확인된 시·도 누리집이 없으면 전국 안내로 보낸다 */
  const links = sido => { const l = (D && D.regions[sido]) || []; return l.length ? l : (D && D.national) || []; };

  global.Advanced = { setData, find, tierOf, statusOf, basisOf, recommend, topicsFor, links, norm, get data() { return D; } };
})(window);
