// 기존 진로설계 보드 기록 가져오기 — 같은 브라우저에 남은 jinro.profiles.v4 학생을 PRO 저장소로 복사한다(원본은 읽기만)
(function () {
  'use strict';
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
    document.getElementById('importJinroBtn').onclick = () => {
      const n = Store.importLegacy();
      if (n) { try { sessionStorage.setItem('jrp.importedNotice', String(n)); } catch (e) {} location.reload(); }
      else Core.banner('warn', '가져오지 못했습니다.', '브라우저 저장 공간을 확인해 주세요.');
    };
  }
  function notice() {
    let n = null;
    try { n = sessionStorage.getItem('jrp.importedNotice'); sessionStorage.removeItem('jrp.importedNotice'); } catch (e) {}
    if (n) Core.banner('info', `진로설계 보드에서 학생 ${n}명을 가져왔습니다.`, '학생 명단에서 골라 이어서 설계하세요.');
  }
  function init() { render(); notice(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
