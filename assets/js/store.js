/* ===========================================================
   store.js — 학생 개별 데이터 저장 (학생 이름을 키로 · 이 브라우저에만)
   개인정보 원칙: 보호자·학생 동의 후에만 이름 저장, 생기부 원문은 기본 미저장,
   서버 전송·저장소 커밋 없음, 언제든 전체 삭제 가능.
   =========================================================== */
(function (global) {
  'use strict';
  const KEY = 'jrp.profiles.v1';          // PRO 전용 — 기존 진로설계(jinro.profiles.v4)와 같은 출처라 키를 나눈다
  const LEGACY_KEY = 'jinro.profiles.v4';  // 읽기만 한다(가져오기). 절대 쓰지 않는다
  const THEME_KEY = 'jrp.theme';
  const LAST_KEY = 'jrp.lastProfile';
  const SNAP_KEY = 'jrp.snapshots.v1';     // 학생별 설계 스냅샷 (되돌리기용)
  const SNAP_MAX = 30;
  /* 스냅샷에는 설계 필드만 담는다 — 생기부 칸·성적은 크고(저장 공간 5MB 한도), 되돌릴 대상이 아니다 */
  const SNAP_FIELDS = ['schoolId', 'schoolName', 'schoolPath', 'trackId', 'entryGrade', 'majorId', 'programId',
    'takenSubjects', 'takenLocked', 'chosenSubjects', 'manualSubjects', 'topicIdx'];
  const BACKUP_APP = 'jinro-roadmap-pro';

  const SYL = ['별빛', '푸른', '하늘', '단단', '고요', '맑은', '너른', '깊은', '새벽', '한결', '바람', '무늬'];

  function newId() {
    const a = SYL[Math.floor(Math.random() * SYL.length)];
    const b = Math.random().toString(16).slice(2, 6);
    return a + '-' + b;
  }

  function readAll() {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}'); }
    catch (e) { Core.banner('warn', '저장된 데이터를 읽지 못했습니다', '형식이 손상되어 새로 시작합니다.'); return {}; }
  }
  function writeAll(all) {
    try { localStorage.setItem(KEY, JSON.stringify(all)); return true; }
    catch (e) {
      Core.banner('warn', '브라우저에 저장하지 못했습니다', '저장 공간이 가득 찼거나 시크릿 모드일 수 있습니다. 리포트를 인쇄/PDF로 남겨 두세요.');
      return false;
    }
  }

  function blank(id) {
    return {
      profileVersion: '5.0',
      studentKey: id,
      studentName: '',           // 실명 (동의 후에만 · 이 브라우저에만)
      nameConsent: false,
      grades: null,              // { source, at, rows:[...] } 생기부에서 읽은 교과 성적
      schoolId: null, schoolName: null, schoolPath: null,
      trackId: null,
      curriculum: '',            // 적용 교육과정 '2022' | '2015' — 학교생활기록부 해석 기준
      entryGrade: null,          // 2 = 2학년 진입, 3 = 3학년 진입
      majorId: null,
      takenSubjects: [],         // 3학년 진입 시 2학년 이수과목 (고정)
      takenLocked: false,
      chosenSubjects: [],        // 이번에 설계한 선택 과목
      manualSubjects: [],        // 공동교육과정·전문교과 등 직접 추가한 과목
      recordSubjects: [],        // 학생부에서 확인된 이수 과목 (학교 편제에 없던 것)
      programId: null,           // 세부 학과 (선택)
      topicIdx: {},              // 과목별 탐구 주제 로테이션 위치
      targetUnivs: [],           // 자세히 볼 목표 대학 (data/univ-docs.json 의 univId)
      record: null,              // { consent, guardianConsent, rawStored, sections, summary, diagnosis, at }
                                 //   sections = 사람이 확인·저장한 생기부 칸 (분석의 근거)
      history: [],
      createdAt: Core.nowKST(),
      updatedAt: Core.nowKST(),
    };
  }

  function readSnaps() {
    try { return JSON.parse(localStorage.getItem(SNAP_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function writeSnaps(all) {
    try { localStorage.setItem(SNAP_KEY, JSON.stringify(all)); return true; } catch (e) { return false; }
  }
  const pickDesign = p => { const d = {}; SNAP_FIELDS.forEach(k => { d[k] = p[k] == null ? null : JSON.parse(JSON.stringify(p[k])); }); return d; };
  const clean = p => { const c = JSON.parse(JSON.stringify(p)); if (c.record) { delete c.record.raw; c.record.rawStored = false; } return c; };   // 원문은 밖으로 내보내지 않음

  const Store = {
    newId,
    list() { return Object.keys(readAll()).sort(); },
    get(id) { return readAll()[id] || null; },
    exists(id) { return !!readAll()[id]; },
    blank,

    save(profile) {
      if (!profile || !profile.studentKey) return false;
      const all = readAll();
      profile.updatedAt = Core.nowKST();
      all[profile.studentKey] = profile;
      const ok = writeAll(all);
      if (ok) { try { localStorage.setItem(LAST_KEY, profile.studentKey); } catch (e) {} }
      return ok;
    },

    remove(id) {
      const all = readAll();
      delete all[id];
      writeAll(all);
      const sn = readSnaps(); delete sn[id]; writeSnaps(sn);
    },

    /* ---------- 설계 스냅샷 · 되돌리기 ---------- */
    snap: {
      list(id) { return (readSnaps()[id] || []).slice().reverse(); },   // 최신이 앞
      /* label 이 없으면(과목 칩 클릭 등) 2분 안의 직전 무제 스냅샷을 덮어써 한도를 아낀다 */
      add(profile, label) {
        if (!profile || !profile.studentKey) return false;
        const all = readSnaps(), arr = all[profile.studentKey] || [];
        const data = pickDesign(profile), last = arr[arr.length - 1];
        if (last && JSON.stringify(last.data) === JSON.stringify(data)) {
          /* 같은 상태는 새로 남기지 않되, 이어진 작업 이름은 붙인다 — "학과 선택 · 권장 과목 자동 선택" (목록에서 찾을 수 있게) */
          if (label && !last.label.split(' · ').includes(label) && last.label.length < 80) {
            last.label = last.auto ? label : last.label + ' · ' + label; last.auto = false;
            all[profile.studentKey] = arr; return writeSnaps(all);
          }
          return false;
        }
        const item = { at: Core.nowKST(), t: Date.now(), label: label || '과목 선택 변경', data };
        if (!label && last && last.auto && Date.now() - (last.t || 0) < 120000) arr[arr.length - 1] = Object.assign(item, { auto: true });
        else arr.push(label ? item : Object.assign(item, { auto: true }));
        all[profile.studentKey] = arr.slice(-SNAP_MAX);
        return writeSnaps(all);
      },
      /* 스냅샷의 설계 필드를 프로필에 덮어쓴 사본을 돌려준다(저장은 호출한 쪽에서) */
      applyTo(profile, item) { return Object.assign(JSON.parse(JSON.stringify(profile)), JSON.parse(JSON.stringify(item.data))); },
    },

    /* ---------- 전체 백업 · 복원 (기기 이전) ---------- */
    backup() {
      const all = readAll(), out = {};
      Object.keys(all).forEach(k => { out[k] = clean(all[k]); });
      return { app: BACKUP_APP, kind: 'backup', format: 1, version: Core.VERSION, exportedAt: Core.nowKST(), count: Object.keys(out).length, profiles: out, snapshots: readSnaps() };
    },
    /* 학생별로 더 최근(updatedAt) 것을 남긴다. 덮어쓰기 전 상태는 스냅샷으로 남겨 되돌릴 수 있게 한다 */
    restore(obj) {
      if (!obj || obj.app !== BACKUP_APP || obj.kind !== 'backup' || !obj.profiles || typeof obj.profiles !== 'object' || Array.isArray(obj.profiles))
        return { ok: false, error: '247 진로 학습 로드맵 PRO의 백업 파일이 아닙니다.' };
      const all = readAll(), sn = readSnaps(), r = { ok: true, added: 0, updated: 0, kept: 0, invalid: 0, names: [] };
      Object.entries(obj.profiles).forEach(([k, p]) => {
        if (!p || typeof p !== 'object' || p.studentKey !== k) { r.invalid++; return; }
        const cur = all[k];
        if (cur && String(cur.updatedAt || '') >= String(p.updatedAt || '')) { r.kept++; return; }
        if (cur) {
          (sn[k] = sn[k] || []).push({ at: Core.nowKST(), t: Date.now(), label: '복원 전 상태', data: pickDesign(cur) });
          r.updated++;
        } else r.added++;
        all[k] = clean(p);
        const inc = (obj.snapshots && Array.isArray(obj.snapshots[k])) ? obj.snapshots[k] : [];
        const seen = new Set((sn[k] || []).map(x => x.at + '|' + x.label));
        sn[k] = (sn[k] || []).concat(inc.filter(x => x && x.data && !seen.has(x.at + '|' + x.label)))
          .sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(-SNAP_MAX);
        r.names.push(p.studentName || k);
      });
      if (!writeAll(all) || !writeSnaps(sn)) return { ok: false, error: '브라우저 저장 공간에 쓰지 못했습니다.' };
      return r;
    },

    log(profile, step, detail) {
      if (!profile) return;
      profile.history = profile.history || [];
      const last = profile.history[profile.history.length - 1];
      if (last && last.step === step && last.detail === detail) return;   // 중복 억제
      profile.history.push({ step, detail: detail || '', at: Core.nowKST() });
      if (profile.history.length > 200) profile.history = profile.history.slice(-200);
    },

    /* 기존 진로설계 보드의 학생 중 PRO에 아직 없는 학생 (같은 브라우저) */
    legacyPending() {
      let legacy = {};
      try { legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || '{}') || {}; } catch (e) { legacy = {}; }
      const mine = readAll();
      return Object.values(legacy).filter(p => p && p.studentKey && !mine[p.studentKey]);
    },
    /* 복사만 한다 — 원래 키는 읽기만 하고 그대로 둔다
       fixSchool(copy) 는 학교를 PRO의 학교 번호로 맞춘다 (import-jinro.js) */
    importLegacy(fixSchool) {
      const list = Store.legacyPending();
      if (!list.length) return 0;
      const all = readAll();
      list.forEach(p => {
        const c = JSON.parse(JSON.stringify(p));
        if (fixSchool) fixSchool(c);
        c.history = (c.history || []).concat([{ step: '가져오기', detail: '진로설계 보드에서 복사', at: Core.nowKST() }]);
        all[c.studentKey] = c;
      });
      return writeAll(all) ? list.length : 0;
    },

    lastUsed() { try { return localStorage.getItem(LAST_KEY); } catch (e) { return null; } },
    theme: {
      get() { try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch (e) { return 'auto'; } },
      set(t) { try { localStorage.setItem(THEME_KEY, t); } catch (e) {} },
    },
  };

  global.Store = Store;
})(window);
