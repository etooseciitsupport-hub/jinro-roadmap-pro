// 기존 진로설계 보드 기록 가져오기 — 같은 브라우저에 남은 jinro.profiles.v4 학생을 PRO 저장소로 복사한다(원본은 읽기만)
(function () {
  'use strict';
  /* 두 보드가 같은 학교에 다른 번호(schoolId)를 쓰는 곳이 있다(서울 등 139곳).
     번호가 없으면 같은 시·도, 시·군·구에서 이름이 같은 학교를 찾고, 그래도 없으면 학교만 비운다 — 다른 학교로 추정하지 않는다 */
  const bare = n => String(n || '').replace(/\(.*?\)/g, '').replace(/\s+/g, '');
  function schoolFixer(regions, missing) {
    const ids = new Set(), byName = new Map();
    regions.sido.forEach(sd => sd.sigungu.forEach(sg => sg.schools.forEach(s => {
      ids.add(s.schoolId);
      byName.set([sd.dir, sg.dir, bare(s.name)].join('/'), s);
    })));
    return c => {
      if (!c.schoolId || ids.has(c.schoolId)) return;
      const [, sido, sigungu] = String(c.schoolPath || '').split('/');
      const hit = byName.get([sido, sigungu, bare(c.schoolName)].join('/'));
      if (hit) { c.schoolId = hit.schoolId; c.schoolPath = hit.path; c.schoolName = hit.name; return; }
      missing.push(c.schoolName || '이름 없는 학교');
      c.schoolId = c.schoolPath = c.schoolName = c.trackId = null;
    };
  }

  function render() {
    const box = document.getElementById('importJinro');
    if (!box || !window.Store || !Store.legacyPending) return;
    const list = Store.legacyPending();
    if (!list.length) { box.innerHTML = ''; return; }
    const names = list.slice(0, 5).map(p => Core.esc(p.studentName || p.studentKey)).join(', ') + (list.length > 5 ? ` 외 ${list.length - 5}명` : '');
    box.innerHTML = `<div class="banner info" style="margin-top:12px">
      <b>기존 진로설계 보드에 저장된 학생 ${list.length}명이 있습니다.</b>
      <span> ${names} — PRO로 가져오면 이어서 설계할 수 있습니다. 원래 진로설계 보드의 기록은 그대로 남습니다(복사).</span>
      <div style="margin-top:8px"><button class="btn sm" type="button" id="importJinroBtn">PRO로 가져오기</button></div></div>`;
    document.getElementById('importJinroBtn').onclick = async e => {
      e.target.disabled = true;
      const regions = await Core.loadJSON('regions.json');
      if (!regions) { e.target.disabled = false; return; }   // loadJSON이 이유를 배너로 알린다
      const missing = [];
      const n = Store.importLegacy(schoolFixer(regions, missing));
      if (n) { try { sessionStorage.setItem('jrp.importedNotice', JSON.stringify({ n, missing: [...new Set(missing)] })); } catch (err) {} location.reload(); }
      else Core.banner('warn', '가져오지 못했습니다.', '브라우저 저장 공간을 확인해 주세요.');
    };
  }
  function notice() {
    let r = null;
    try { r = JSON.parse(sessionStorage.getItem('jrp.importedNotice')); sessionStorage.removeItem('jrp.importedNotice'); } catch (e) {}
    if (!r) return;
    /* 배너는 한 번에 하나만 보이므로 안내를 한 문장으로 합친다 */
    if (r.missing.length) Core.banner('warn', `진로설계 보드에서 학생 ${r.n}명을 가져왔습니다. 학교를 다시 골라야 하는 학생이 있습니다.`, `PRO에 아직 없는 학교: ${r.missing.join(', ')} — 학과와 고른 과목은 그대로 있습니다.`);
    else Core.banner('info', `진로설계 보드에서 학생 ${r.n}명을 가져왔습니다.`, '학생 명단에서 골라 이어서 설계하세요.');
  }
  function init() { render(); notice(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
