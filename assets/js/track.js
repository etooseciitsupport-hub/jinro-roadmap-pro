// 이용 통계 — 어느 화면까지 썼는지만 GA4로 보낸다. 이름·학교·학과·과목·성적·생기부는 보내지 않는다
(function () {
  'use strict';
  /* GA4 측정 ID(G-로 시작) — 비어 있으면 아무것도 불러오거나 보내지 않는다 */
  const GA_ID = 'G-YJCXG8BJXG';
  const HOST = 'etooseciitsupport-hub.github.io';   // 운영 주소에서만 센다 (개발·시험 접속 제외)
  const SCREENS = ['start', 'home', 'school', 'major', 'record', 'design', 'inq', 'report', 'snu'];
  const EVENTS = ['roadmap_start', 'roadmap_complete', 'report_print'];
  const on = /^G-[A-Z0-9]{8,12}$/.test(GA_ID) && location.hostname === HOST
    && navigator.globalPrivacyControl !== true && navigator.doNotTrack !== '1';

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  const page = location.origin + location.pathname;

  /* 주소에서는 홍보 경로(utm_*)만 남긴다 */
  function cleanURL() {
    const keep = new URLSearchParams();
    new URLSearchParams(location.search).forEach((v, k) => { if (/^utm_(source|medium|campaign|content|term)$/.test(k)) keep.set(k, v); });
    const q = keep.toString();
    return page + (q ? '?' + q : '');
  }

  if (on) {
    /* 새 GA4 속성은 config에 적은 값을 무시한다(페이지 내 구성 중복 무시) — 반드시 set으로 js보다 먼저 보낸다 */
    gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
    gtag('set', { send_page_view: false, page_location: cleanURL(), page_title: '247 PRO',
      allow_google_signals: false, allow_ad_personalization_signals: false });
    gtag('js', new Date());
    gtag('config', GA_ID, { send_page_view: false });
    const s = document.createElement('script');
    s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(s);
    document.addEventListener('DOMContentLoaded', () => { const n = document.getElementById('trackNote'); if (n) n.hidden = false; });
  }

  /* 화면을 연달아 옮기면(과목 → 탐구) 마지막 화면만 센다 */
  let timer = null, last = '';
  function screen(name) {
    if (!on || !SCREENS.includes(name)) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const onb = document.getElementById('onb');
      if (document.body.classList.contains('booting') || (onb && !onb.hidden) || name === last) return;
      last = name;
      gtag('event', 'page_view', { page_title: name, screen: name });
    }, 400);
  }
  /* kind: new(처음) · redo(다시 만들기) */
  function event(name, kind) {
    if (!on || !EVENTS.includes(name)) return;
    gtag('event', name, kind === 'new' || kind === 'redo' ? { kind } : {});
  }
  window.Track = { screen, event };
})();
