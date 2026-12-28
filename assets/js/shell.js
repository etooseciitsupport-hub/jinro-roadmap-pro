// 앱 껍데기 — 질문형 시작, 과목 상세 시트, 더보기 메뉴, 뒤로 가기, 마지막 로드맵 바로 열기 (판정·데이터 로직은 app.js)
(function () {
  'use strict';
  const { $, $$, el, esc, loadJSON } = Core;
  const H = () => window.JinroHost;
  const seen = step => { if (window.Track) window.Track.screen(step); };
  const did = (name, kind) => { if (window.Track) window.Track.event(name, kind); };
  const FLAG = { onb: 'jrp.onb', resume: 'jrp.resume' };
  const flag = {
    get(k) { try { return localStorage.getItem(FLAG[k]); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(FLAG[k], v); } catch (e) { /* 저장이 막힌 브라우저에서는 매번 처음처럼 연다 */ } },
  };

  /* ---------- 겹쳐 뜨는 화면(시트·더보기)과 뒤로 가기 ----------
     휴대폰의 뒤로 가기는 시트를 닫거나 이전 화면으로 돌아가야 한다. */
  let overlay = null;          // { close() }
  let popping = false;
  function openOverlay(close) {
    if (overlay) { const o = overlay; overlay = { close }; o.close(); return; }   // 더보기 → 시트: 뒤로 가기 한 번으로 닫히게 자리를 물려받는다
    overlay = { close }; history.pushState({ ov: 1 }, '', location.hash || '#home');
  }
  function dismiss() { if (overlay) history.back(); }
  window.addEventListener('popstate', () => {
    if (overlay) { const o = overlay; overlay = null; o.close(); return; }
    if (!$('#onb').hidden) return;
    const step = location.hash.slice(1) || 'home';
    popping = true;
    if (step === 'inq') { H().go('design'); H().showPane('inq'); } else H().go(step);
    popping = false;
  });
  function onGo(step) {
    if (step !== 'design') seen(step);   // 과목·탐구는 showDesignPane 에서 센다
    if (overlay) { const o = overlay; overlay = null; o.close(); history.replaceState(null, '', '#' + step); return; }
    if (popping || location.hash === '#' + step) return;
    history[location.hash ? 'pushState' : 'replaceState'](null, '', '#' + step);
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && overlay && !$('#modal').classList.contains('on')) dismiss(); });

  /* 열려 있는 창 안에서만 Tab 이 돌게 한다 */
  function trap(box) {
    box.addEventListener('keydown', e => {
      if (e.key !== 'Tab') return;
      const f = $$('button:not(:disabled), input:not(:disabled), a[href], [tabindex="0"]', box).filter(n => n.offsetParent);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }

  /* ---------- 더보기 (휴대폰) ---------- */
  function initMore() {
    const btn = $('#navMore');
    const set = on => { document.body.classList.toggle('more-open', on); btn.setAttribute('aria-expanded', String(on)); };
    btn.onclick = () => { if (overlay) return dismiss(); set(true); openOverlay(() => set(false)); };
    $('#navDim').onclick = dismiss;
  }

  /* ---------- 처음부터 다시 하기 ----------
     기본은 '다시 만들기'(기록은 두고 설계만 새로). 지우기는 따로 고르고 한 번 더 확인한다. */
  const RESTART = 'jrp.restart';   // 지운 뒤 새로 고침하면 질문부터 연다 (이 탭에서 한 번만)
  const current = () => { const p = H().S.profile; return (p && Store.get(p.studentKey)) || null; };
  function openRestart() {
    const cur = current(), sheet = $('#sheet'), box = $('.sheet-box', sheet), back = document.activeElement;
    if (!cur) { if (overlay) onGo('start'); return openOnb(); }
    const who = cur.studentName || '이름 없는 로드맵';
    let after = null;
    const then = fn => { after = fn; dismiss(); };   // 시트가 다 닫힌 뒤에 다음 화면을 연다
    box.innerHTML = '';
    const wipe = choice('모두 지우고 새로 시작', '이 로드맵의 설계, 생기부 진단, 성적, 변경 이력을 모두 지워요. 되돌릴 수 없어요.', false, () => {
      if (!confirm(`'${who}'의 모든 자료(설계·진단·성적·변경 이력)를 지울까요?\n되돌릴 수 없습니다. 다른 학생의 자료는 그대로 남습니다.`)) return;
      then(() => {
        Store.remove(cur.studentKey);
        try { sessionStorage.setItem(RESTART, '1'); } catch (e) { /* 막힌 브라우저에서는 학생 관리 화면이 열린다 */ }
        location.reload();
      });
    });
    wipe.classList.add('danger');
    box.append(el('div', { class: 'sh-head plain' }, [
      el('div', {}, [el('h2', { id: 'shTitle', text: '처음부터 다시 하기' }), el('p', { class: 'note', text: [who, cur.schoolName].filter(Boolean).join(' · ') })]),
      el('button', { class: 'sh-x', type: 'button', 'aria-label': '닫기', text: '✕', onclick: dismiss }),
    ]), el('div', { class: 'sh-body' }, [
      choice('이 로드맵 다시 만들기', '학년, 학교, 학과를 다시 골라요. 생기부 진단과 성적은 남고, 이전 설계는 변경 이력에서 되돌릴 수 있어요.', false, () => then(() => openOnb(cur))),
      wipe,
    ]));
    sheet.hidden = false; box.scrollTop = 0;
    openOverlay(() => { sheet.hidden = true; document.body.classList.remove('locked-scroll'); if (after) after(); else if (back && back.isConnected) back.focus(); });
    document.body.classList.add('locked-scroll'); box.focus();
  }

  /* ---------- 과목 상세 시트 ---------- */
  function openSubject(sub, opts) {
    const S = H().S, m = H().subjectMeta(sub), past = !!(opts && opts.past), lvl = H().recLevel(sub);
    const sheet = $('#sheet'), box = $('.sheet-box', sheet), back = document.activeElement;
    const card = $$('#designOut .inq[data-sub]').find(n => n.dataset.sub === sub);
    const regen = card && $('.regen', card);
    box.innerHTML = '';
    box.appendChild(el('div', { class: 'sh-head' }, [
      el('i', { class: 'g k-' + H().areaGroup(sub), 'aria-hidden': 'true', text: H().areaGroup(sub) === '제2외국어' ? '외' : H().areaGroup(sub)[0] }),
      el('div', {}, [
        el('h2', { id: 'shTitle', text: sub }),
        el('p', { class: 'note', text: [m && m.area, m && m.category, m && m.credits && m.credits + '학점', lvl === 'core' ? '핵심 과목' : lvl ? '권장 과목' : ''].filter(Boolean).join(' · ') || '직접 추가한 과목' }),
      ]),
      el('button', { class: 'sh-x', type: 'button', 'aria-label': '닫기', text: '✕', onclick: dismiss }),
    ]));
    const body = el('div', { class: 'sh-body' });
    if (card) {
      body.appendChild(el('h3', { text: $('h4', card).textContent.split(' — ').slice(1).join(' — ') }));
      Array.from(card.children).filter(n => !n.matches('.htitle, .fold-btn')).forEach(n => body.appendChild(n.cloneNode(true)));
    } else body.appendChild(el('p', { class: 'note', text: past ? '이미 들은 과목이라 새 탐구 주제는 붙이지 않았습니다.'
      : S.selected.size ? '이 과목에 맞는 탐구 주제가 남아 있지 않습니다. 없는 주제를 지어내지 않고 비워 두었습니다.' : '과목을 고르면 탐구 주제가 붙습니다.' }));
    box.appendChild(body);
    const act = el('div', { class: 'sh-act' });
    if (regen) act.appendChild(el('button', { class: 'btn', type: 'button', text: '다른 주제 보기', onclick: () => {
      regen.click(); H().renderHome(); fill(sub, opts);
    } }));
    if (S.research && S.research.subjects && S.research.subjects[sub])
      act.appendChild(el('button', { class: 'btn ghost', type: 'button', text: '도서·논문', onclick: () => H().openResearch(sub) }));
    if (!past) act.appendChild(el('button', { class: 'btn ghost', type: 'button', text: '로드맵에서 빼기', onclick: () => {
      S.selected.delete(sub); S.manual = S.manual.filter(x => x !== sub); S.fromRecord = S.fromRecord.filter(x => x !== sub);   // 직접 추가한 과목은 목록에서도 뺀다
      H().renderBuilder(); H().persist(null); H().renderDesign(); H().renderHome();
      dismiss(); H().banner('info', `${sub} 과목을 뺐습니다.`, '아래 [변경 이력]에서 되돌릴 수 있습니다.');
    } }));
    if (act.children.length) box.appendChild(act);
    if (!sheet.hidden) { box.focus(); return; }
    sheet.hidden = false; document.body.classList.add('locked-scroll'); box.scrollTop = 0; box.focus();
    openOverlay(() => { sheet.hidden = true; document.body.classList.remove('locked-scroll'); if (back && back.isConnected) back.focus(); });
  }
  const fill = (sub, opts) => openSubject(sub, opts);

  /* ===========================================================
     질문형 시작 — 한 화면에 하나씩 묻는다
     학년 → 학교(→ 과정) → 학과 → (3학년: 2학년 때 들은 과목) → 이름(선택) → 로드맵
     =========================================================== */
  let A = null;   // 답
  function order() {
    const o = ['welcome', 'grade', 'school'];
    if (A.doc && myTracks().length > 1) o.push('track');
    o.push('major');
    if (A.grade === 3 && takenPhases().length) o.push('taken');
    if (A.redo) o.shift(); else o.push('name');   // 다시 만들기는 같은 학생이라 인사말·이름을 건너뛴다
    return o;
  }
  const myTracks = () => H().tracksFor(A.doc, A.grade);   // 학년에 맞는 입학연도의 과정만
  const curTrack = () => A.doc && (myTracks().find(t => t.trackId === A.trackId) || myTracks()[0]);
  const takenPhases = () => ((curTrack() || {}).phases || []).filter(p => p.grade === 2 && (p.options || []).length);
  const schools = () => ((H().S.regions && H().S.regions.sido) || []).flatMap(sd => (sd.sigungu || []).flatMap(sg =>
    (sg.schools || []).map(sc => Object.assign({ where: `${sd.name} ${sg.name}` }, sc))));

  /* redo: 다시 만들 학생의 저장된 기록. 답을 다 고를 때까지 저장된 것은 바꾸지 않는다 */
  function openOnb(redo) {
    A = { step: 'welcome', grade: null, school: null, doc: null, trackId: null, major: null, program: null, field: '', taken: new Set(), name: '', consent: false, redo: null };
    if (redo) Object.assign(A, { redo, step: 'grade', grade: redo.entryGrade, school: redo.schoolPath ? { path: redo.schoolPath } : null, trackId: redo.trackId,
      major: redo.majorId, program: redo.programId, taken: new Set(redo.takenSubjects || []) });
    $('#onb').hidden = false; document.body.classList.add('locked-scroll');
    did('roadmap_start', redo ? 'redo' : 'new');
    draw();
  }
  function closeOnb() { $('#onb').hidden = true; document.body.classList.remove('locked-scroll'); flag.set('onb', 'done'); }
  const move = d => { const o = order(); if (A.redo && d > 0 && A.step === o[o.length - 1]) return build(false); A.step = o[Math.max(0, Math.min(o.length - 1, o.indexOf(A.step) + d))]; draw(); };

  const choice = (title, sub, on, pick, extra) => {
    const b = el('button', { type: 'button', class: 'ch' + (on ? ' on' : ''), 'aria-pressed': String(!!on), onclick: pick });
    b.appendChild(el('b', { text: title }));
    if (sub) b.appendChild(el('span', { text: sub }));
    if (extra) b.appendChild(extra);
    return b;
  };

  function draw() {
    const root = $('#onb'), o = order(), i = o.indexOf(A.step);
    root.innerHTML = '';
    const top = el('div', { class: 'onb-top' });
    top.appendChild(i > 0 ? el('button', { type: 'button', class: 'onb-back', 'aria-label': '이전 질문', text: '‹', onclick: () => move(-1) }) : el('span'));
    top.appendChild(el('div', { class: 'onb-bar', role: 'progressbar', 'aria-label': '진행', 'aria-valuemin': '0', 'aria-valuemax': String(o.length - 1), 'aria-valuenow': String(i),
      html: `<i style="width:${Math.round(i / (o.length - 1) * 100)}%"></i>` }));
    top.appendChild(el('button', { type: 'button', class: 'onb-x', text: '나가기', onclick: () => { closeOnb(); if (!H().S.school) H().go('start'); } }));
    const main = el('div', { class: 'onb-main' }), foot = el('div', { class: 'onb-foot' });
    const ask = (t, d) => { main.appendChild(el('h2', { id: 'onbTitle', tabindex: '-1', text: t })); if (d) main.appendChild(el('p', { class: 'onb-d', text: d })); };
    SCREENS[A.step](main, foot, ask);
    root.append(top, main); if (foot.children.length) root.appendChild(foot);
    const f = $('[data-focus]', main) && matchMedia('(min-width:900px)').matches ? $('[data-focus]', main) : $('#onbTitle');
    if (f) f.focus({ preventScroll: true });
    main.scrollTop = 0;
  }

  const SCREENS = {
    welcome(main, foot, ask) {
      main.classList.add('hello');
      main.appendChild(el('p', { class: 'onb-brand', text: '247 진로 학습 로드맵 PRO' }));
      ask('우리 학교에서 들을 과목, 학과에 맞춰 짜 드릴게요');
      main.appendChild(el('p', { class: 'onb-d', text: '학년, 학교, 희망 학과만 고르면 2·3학년 과목과 과목별 탐구 주제가 담긴 로드맵이 만들어져요.' }));
      main.appendChild(el('ul', { class: 'demo', 'aria-hidden': 'true', html:
        '<li><i class="g k-수학">수</i><b class="mk">미적분Ⅱ</b></li><li><i class="g k-과학">과</i><b class="mk">물리학</b></li><li><i class="g k-정보">정</i><b>데이터 과학</b></li>' }));
      foot.appendChild(el('button', { class: 'btn', type: 'button', text: '시작하기', onclick: () => move(1) }));
      const n = Store.list().length, old = Store.legacyPending().length;
      if (n || old) foot.appendChild(el('button', { class: 'btn ghost', type: 'button', text: n ? '저장된 로드맵 열기' : '진로설계 보드 기록 가져오기', onclick: () => { closeOnb(); H().go('start'); } }));
      foot.appendChild(el('p', { class: 'note', text: '입력한 내용은 이 기기에만 저장돼요. 합격 여부를 예측하지 않습니다.' }));
    },
    grade(main, foot, ask) {
      ask('몇 학년 과목을 준비하나요?', A.redo ? '끝까지 고르기 전에는 지금 로드맵이 바뀌지 않아요.' : '');
      const pick = g => { if (A.grade !== g || g === 2) A.taken.clear(); A.grade = g; move(1); };
      main.append(choice('2학년부터', '지금 1학년이에요. 2·3학년 과목을 함께 짜요.', A.grade === 2, () => pick(2)),
        choice('3학년만', '지금 2학년이에요. 들은 과목을 빼고 3학년 과목을 짜요.', A.grade === 3, () => pick(3)));
    },
    school(main, foot, ask) {
      const all = schools();
      ask('어느 학교에 다니나요?', `전국 ${all.length.toLocaleString()}개 학교의 편제표가 들어 있어요.`);
      const inp = el('input', { type: 'search', placeholder: '학교 이름 검색', 'aria-label': '학교 이름 검색', 'data-focus': '', autocomplete: 'off' });
      const lack = s => (s.lack || []).filter(g => A.grade !== 3 || g === 3).join('·');   // 과목표가 비었거나 일부뿐인 학년
      const list = el('div', { class: 'ch-list', 'aria-live': 'polite' });
      const show = () => {
        const q = inp.value.trim(), hit = all.filter(s => Core.matches(s.name, q)); list.innerHTML = '';
        if (A.redo && A.school && !q) hit.sort((a, b) => (b.path === A.school.path) - (a.path === A.school.path));   // 지금 학교를 맨 위에
        hit.slice(0, 40).forEach(s => list.appendChild(choice(s.name.replace(/\(.*\)/, ''), `${s.where} · ${s.type || '유형 미기재'}${lack(s) ? ` · ${lack(s)}학년 과목표 부족` : ''}`, A.school && A.school.path === s.path, () => pick(s))));
        if (hit.length > 40) list.appendChild(el('p', { class: 'note', text: `${hit.length}곳 중 40곳만 보여 드려요. 학교 이름을 더 입력해 주세요.` }));
        if (!hit.length) list.appendChild(el('p', { class: 'onb-none', html: `<b>${esc(q)}</b> 학교는 아직 편제표가 없어요.<br>편제표 없이 과목을 추천하면 틀릴 수 있어서, 이 학교는 아직 만들 수 없습니다.` }));
      };
      let busy = false;
      const pick = async s => {
        if (busy) return; busy = true;
        const doc = await loadJSON(s.path); busy = false;
        if (!doc || !(doc.tracks || []).length) { list.innerHTML = ''; list.appendChild(el('p', { class: 'onb-none', text: '학교 자료를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 골라 주세요.' })); return; }
        if (!A.school || A.school.path !== s.path) { A.trackId = null; A.taken.clear(); }
        A.school = s; A.doc = doc; move(1);
      };
      inp.oninput = show; main.append(inp, list); show();
    },
    track(main, foot, ask) {
      ask('어떤 과정인가요?', '같은 학교라도 과정마다 고를 수 있는 과목이 달라요.');
      myTracks().forEach(t => main.appendChild(choice(t.label, '', A.trackId === t.trackId, () => { if (A.trackId !== t.trackId) A.taken.clear(); A.trackId = t.trackId; move(1); })));
    },
    major(main, foot, ask) {
      const S = H().S, majors = S.majorIndex.majors, progs = S.programIndex.programs;
      ask('어떤 학과에 관심 있나요?', '아직 못 정했다면 계열만 골라도 돼요. 나중에 언제든 바꿀 수 있어요.');
      const inp = el('input', { type: 'search', placeholder: '학과 이름 검색', 'aria-label': '학과 이름 검색', 'data-focus': '', autocomplete: 'off' });
      const tabs = el('div', { class: 'onb-tabs', role: 'group', 'aria-label': '계열' }), list = el('div', { class: 'ch-list two', 'aria-live': 'polite' });
      const show = () => {
        tabs.innerHTML = ''; list.innerHTML = '';
        [{ majorId: '', name: '전체' }, ...majors].forEach(m => tabs.appendChild(el('button', { type: 'button', class: A.field === m.majorId ? 'on' : '', 'aria-pressed': String(A.field === m.majorId), text: m.name,
          onclick: () => { A.field = m.majorId; show(); } })));
        const q = inp.value.trim(), hit = progs.filter(p => (!A.field || p.majorId === A.field) && Core.matches(p.name, q));
        const f = majors.find(m => m.majorId === A.field);
        if (f && !q) list.appendChild(choice('학과는 아직 못 정했어요', `${f.name} 계열에 맞춰 짜 드려요`, A.major === f.majorId && !A.program, () => pick(f.majorId, null)));
        hit.forEach(p => list.appendChild(choice(p.name, p.field, A.program === p.programId, () => pick(p.majorId, p.programId))));
        if (!hit.length) list.appendChild(el('p', { class: 'onb-none', html: `<b>${esc(q)}</b> 학과는 아직 없어요. 비슷한 학과를 찾거나, 위에서 계열을 골라 주세요.` }));
      };
      const pick = (m, p) => { A.major = m; A.program = p; move(1); };
      inp.oninput = show; main.append(inp, tabs, list); show();
    },
    taken(main, foot, ask) {
      ask('2학년 때 들은 과목을 모두 골라 주세요', '이미 들은 과목은 고정하고, 3학년 과목만 새로 추천해요.');
      const next = el('button', { class: 'btn', type: 'button', onclick: () => move(1) });
      const sync = () => { next.textContent = A.taken.size ? `${A.taken.size}과목 골랐어요` : '나중에 고를게요'; };
      const tp = takenPhases(), shown = new Set();   // 두 학기에 다 열린 과목은 한 번만 묻는다
      const open = new Set(tp.flatMap(p => p.options.map(o => o.subject)));
      A.taken.forEach(s => { if (!open.has(s)) A.taken.delete(s); });   // 화면에 없는 과목이 몰래 남지 않게
      tp.forEach(p => {
        if (tp.length > 1) main.appendChild(el('h3', { class: 'onb-sem', text: p.label.replace(/^2학년 /, '') }));
        const pool = el('div', { class: 'onb-pool' });
        p.options.filter(o => !shown.has(o.subject) && shown.add(o.subject)).forEach(o => {
          const b = el('button', { type: 'button', class: A.taken.has(o.subject) ? 'on' : '', 'aria-pressed': String(A.taken.has(o.subject)), text: o.subject });
          b.onclick = () => { const on = !A.taken.has(o.subject); on ? A.taken.add(o.subject) : A.taken.delete(o.subject); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); sync(); };
          pool.appendChild(b);
        });
        main.appendChild(pool);
      });
      sync(); foot.appendChild(next);
    },
    name(main, foot, ask) {
      ask('어떤 이름으로 저장할까요?', '이름은 이 기기의 브라우저에만 남아요. 이름 없이 만들어도 괜찮아요.');
      const inp = el('input', { type: 'text', maxlength: '24', placeholder: '이름 또는 별명', 'aria-label': '이름 또는 별명', 'data-focus': '', autocomplete: 'off', value: A.name });
      const ok = el('input', { type: 'checkbox', id: 'onbConsent' }); ok.checked = A.consent;
      const err = el('p', { class: 'onb-err', role: 'alert' });
      main.append(inp, el('label', { class: 'chk' }, [ok, el('span', { text: '보호자와 학생이 이름 저장에 동의했어요' })]), err);
      const mk = el('button', { class: 'btn', type: 'button', text: '이 이름으로 만들기' });
      const sync = () => {
        A.name = inp.value.trim(); A.consent = ok.checked;
        const dup = A.name && Store.exists(A.name);
        err.textContent = dup ? '이미 저장된 이름이에요. 다른 이름을 써 주세요.' : '';
        mk.disabled = !A.name || !A.consent || !!dup;
      };
      inp.oninput = ok.onchange = sync; sync();
      inp.onkeydown = e => { if (e.key === 'Enter' && !mk.disabled) mk.click(); };
      mk.onclick = () => build(true);
      foot.append(mk, el('button', { class: 'btn ghost', type: 'button', text: '이름 없이 만들기', onclick: () => build(false) }));
    },
  };

  async function build(named) {
    const root = $('#onb');
    root.innerHTML = '<div class="onb-main making" role="status"><h2 id="onbTitle">로드맵을 만들고 있어요</h2><p class="onb-d">우리 학교에 열린 과목과 학과 권장 과목을 맞춰 보는 중</p><div class="spin"></div></div>';
    try {
      const redo = A.redo && JSON.parse(JSON.stringify(A.redo));
      let id = redo ? redo.studentKey : A.name;
      if (!named && !redo) do { id = Store.newId(); } while (Store.exists(id));
      if (redo) Store.snap.add(redo, '다시 만들기 직전');
      const who = redo ? { studentName: redo.studentName, nameConsent: redo.nameConsent, grades: redo.grades, record: redo.record, history: redo.history, createdAt: redo.createdAt }
        : { studentName: named ? A.name : '', nameConsent: !!named };
      const p = Object.assign(Store.blank(id), who, {
        entryGrade: A.grade, schoolPath: A.school.path, trackId: (curTrack() || {}).trackId || null,
        majorId: A.major, programId: A.program, takenSubjects: [...A.taken], takenLocked: A.taken.size > 0,
      });
      await H().loadProfile(p, false);
      if (!p.schoolId || !H().S.major) throw new Error('자료를 불러오지 못했습니다');
      if (redo) H().applyRecord();   // 생기부에 적힌 이수 과목은 새 학교에서도 '들은 과목'으로
      H().autoSelect(); H().renderBuilder(); H().renderDesign();
      H().persist(redo ? '로드맵 다시 만들기' : '로드맵 만들기', (H().S.program || H().S.major || {}).name || '');
      closeOnb(); H().go('home');
      did('roadmap_complete', redo ? 'redo' : 'new');
      const bn = $('#banners'); $$('.banner:not(.err)', bn).forEach(n => n.remove());
      if (redo) H().banner('info', '로드맵을 다시 만들었습니다.', '이전 설계는 아래 [변경 이력]의 "다시 만들기 직전"에서 되돌릴 수 있습니다.');
    } catch (e) {
      if (A.redo) Store.save(JSON.parse(JSON.stringify(A.redo)));   // 도중에 실패하면 원래 기록으로
      root.innerHTML = '';
      root.appendChild(el('div', { class: 'onb-main making', role: 'alert' }, [el('h2', { text: '로드맵을 만들지 못했어요' }), el('p', { class: 'onb-d', text: '답은 그대로 남아 있어요. 다시 시도해 주세요. (' + (e.message || e) + ')' }),
        el('button', { class: 'btn', type: 'button', text: '다시 시도', onclick: () => { const o = order(); A.step = o[o.length - 1]; draw(); } }),
        A.redo ? el('button', { class: 'btn ghost', type: 'button', text: '원래 로드맵으로 돌아가기', onclick: () => { closeOnb(); H().loadProfile(Store.get(A.redo.studentKey), false); } }) : null].filter(Boolean)));
    }
  }

  /* ---------- 시작 ---------- */
  async function ready() {
    try {
      const chk = $('#resumeChk'); chk.checked = flag.get('resume') !== 'off';
      chk.onchange = () => flag.set('resume', chk.checked ? 'on' : 'off');
      $('#startOnb').onclick = () => openOnb();
      $('#restartBtn').onclick = openRestart;
      let again = null;
      try { again = sessionStorage.getItem(RESTART); sessionStorage.removeItem(RESTART); } catch (e) { /* 없으면 평소처럼 */ }
      if (again) return openOnb();
      const last = Store.lastUsed(), p = last && Store.get(last);
      if (chk.checked && p && p.schoolPath) await H().loadProfile(p, false);
      else if (!Store.list().length && flag.get('onb') !== 'done') openOnb();
    } finally { document.body.classList.remove('booting'); seen(H().S.step); }
  }

  initMore();
  trap($('#onb')); trap($('#sheet'));
  $('#sheet [data-close]').onclick = dismiss;
  window.AppShell = { ready, onGo, openSubject, openOnb };
})();
