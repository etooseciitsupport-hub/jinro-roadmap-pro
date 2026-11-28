# 247 진로 학습 로드맵 PRO — 결정 기록

## 2026-11-28 시작
- 사용자: "진로진학설계 파트만 떼서 UI·UX 강화, DB 강화로 고도화. 별도 단독 URL. 입시의신과 다름." (포크 세션)
- 결정: 이름 **247 진로 학습 로드맵 PRO** · 기술 정적 JS 유지 · hub 계정 새 저장소 · DB 강화 4개 전부(학교 확대·학과/탐구 확대·학생 기록 저장·품질/출처).
- 저장소 이름 `jinro-roadmap-pro`는 내 제안(사용자 미확정).
- 출발점 = deploy/jinro-dash v6.0(0ab6e7b). hub 운영본과 같은 커밋. git clone으로 이력 유지, 원격 이름 jinro-dash-local(로컬 참조용, 푸시 대상 아님).
- 같은 출처(hub) 주의: 기존 진로설계·247과 localStorage 공유 → PRO는 `jrp.*` 새 키, 기존 `jinro.profiles.v4`는 읽어서 복사만. 기존 앱 기록에 쓰지 않는다.
- 단계 순서: 안전한 분리(P0) → 체감 UX(P1·P2) → 기록(P3) → 출처 틀(P4) → 데이터 확대(P5·P6). 출처 틀을 먼저 세워야 데이터를 넓힐 때 품질 규칙이 같이 따라붙는다.
- 학교 확대는 두 층: 성취도·개설 실적(동여지도 정리본 1,804교) / 편제(편제표 PDF — 맥미니 원본). 편제 없이 성취도만 있는 학교는 "과목 설계"가 제한된다는 점을 화면에 정직하게 표시해야 함.

## 2026-11-29 P0
- **진단실 연결 제외** (사용자 결정): PRO는 jrp.* 키라 진단실이 PRO 학생을 못 읽음 → PRO는 단독, bridge.js 로딩만 뺌(파일 유지, 한 줄로 복구 가능). 진단실은 247 입시의신 영역.
- 가져오기는 복사만: Store.legacyPending/importLegacy. 원본 jinro.profiles.v4 는 읽기만. E2E가 setItem/removeItem 을 가로채 jinro.* 쓰기 0건을 새로고침 넘어 누적 확인(sessionStorage 로그).
- E2E 하드코딩(/tmp/node_modules·/opt/pw-browsers·/home/claude·localhost:8899) → tools/e2e/_env.mjs 공통화. 서버 없이 route로 http://jrp.test/ 응답 — 포트 충돌 없음(8899는 드라이브 실측 서버가 사용 중이었음). 외부 요청 차단.
- 기준선 tools/e2e/baseline/ = v6.0 그대로의 출력. 대조 결과 9종 동일, 2종 의도된 차이(버전 문자열 / 리포트 섹션 10→9 = bridge 정밀분석 섹션).
- full-flow가 연속 실행 첫 회차에 출력 0줄로 끝난 적 1회(재현 안 됨). 다시 보이면 원인 조사.
- Playwright는 workspace/.e2e-tools/ 에 설치(임시 폴더는 세션이 바뀌면 지워져 실행이 깨졌음).
- VERSION = 'pro-1.0.0' (index.html ?v= 와 일치, pro-p0가 검사).
