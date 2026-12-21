# 데이터 파일마다 출처(provenance: 출처·기준연도·신뢰도·근거·기록일)를 넣는 1회용 스크립트 — 근거가 있는 값만 넣고, 없으면 baseYear=None(미기재)
# 실행: python3 tools/add-provenance.py   (다시 돌려도 같은 결과 — 기존 provenance 를 덮어씀)
import json, glob, os, subprocess

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')
TODAY = '2026-12-02'
HAND_FORMATTED = {'subject-map-2015.json'}


def P(source, baseYear, confidence, evidence):
    return {'source': source, 'baseYear': baseYear, 'confidence': confidence, 'evidence': evidence, 'recordedAt': TODAY}


def save(rel, d):
    # 원래(마지막 커밋) 파일의 들여쓰기·끝 줄바꿈을 그대로 따른다 — diff 를 provenance 추가분으로만 줄이기 위함
    path = os.path.join(ROOT, rel)
    try:
        raw = subprocess.run(['git', 'show', 'HEAD:data/' + rel], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    except Exception:
        raw = open(path, encoding='utf8').read()
    if rel in HAND_FORMATTED and 'provenance' in d:
        # 손으로 정리한 형식(한 줄에 한 쌍)은 다시 쓰지 않고 schemaVersion 다음 줄에 출처 블록만 끼운다
        block = json.dumps({'provenance': d['provenance']}, ensure_ascii=False, indent=2)[2:-2]
        out = raw.replace('"schemaVersion": "' + d['schemaVersion'] + '",\n', '"schemaVersion": "' + d['schemaVersion'] + '",\n' + block + ',\n', 1)
        with open(path, 'w', encoding='utf8') as f:
            f.write(out)
        return
    lines = raw.split('\n')
    ind = (len(lines[1]) - len(lines[1].lstrip(' '))) if len(lines) > 1 else 0
    out = json.dumps(d, ensure_ascii=False, indent=ind if ind else None)
    with open(path, 'w', encoding='utf8') as f:
        f.write(out + ('\n' if raw.endswith('\n') else ''))


def insert_after(d, after, key, val):
    out = {}
    for k, v in d.items():
        if k == key:
            continue
        out[k] = v
        if k == after:
            out[key] = val
    if key not in out:
        out[key] = val
    return out


LEGACY = 'legacy/index.html 원본(이 데이터를 뽑아 온 v4 화면)의 출처 표기'
SCHOOLS = {
    'chungcheong-daejeon-yuseong': (
        P('교육과정 편제표 — 2025·2023학년도 입학생 (학교 제공)', 2025, '학교 제공', 'source 필드 "2025·2023학년도 입학생 교육과정편제표". 기준연도는 최신 입학생 학년도'),
        P('교과별 학업성취사항 (학교 제공 엑셀)', 2025, '학교 제공', 'achievement.source "2025학년도 교과별 학업성취사항"')),
    'gyeonggi-gwacheon-gwacheon': (
        P('교육과정 편제표 — 2026학년도 입학생 (학교 제공)', 2026, '학교 제공', 'source 필드 "2026학년도 입학생 교육과정 편제표"'),
        P('교과별 학업성취사항 (학교 제공)', 2025, '학교 제공', 'achievement.source "2025학년도 교과별 학업성취사항"')),
}
SEOUL_CURR = '학교알리미 「학교교육과정 편성·운영·평가 계획」 편제표·단위배당표'
SEOUL_ACH = '학교알리미 「교과별 학업성취 사항」 공시'

for f in sorted(glob.glob(os.path.join(ROOT, 'schools/**/*.json'), recursive=True)):
    rel = os.path.relpath(f, ROOT)
    d = json.load(open(f, encoding='utf8'))
    sid = d['schoolId']
    if sid in SCHOOLS:
        curr, ach = SCHOOLS[sid]
    else:
        y = 2026 if sid == 'seoul-gangnam-gyeonggi' else None
        curr = P(SEOUL_CURR, y, '공개데이터',
                 LEGACY + ' — "경기고 = 2026학년도"' + ('' if y else '. 이 학교의 편제 학년도는 원본에 없어 미기재'))
        ach = P(SEOUL_ACH, 2025, '공개데이터', LEGACY + ' — "교과별 학업성취 사항(2025학년도)", legacy/ach.js 에 이 학교 포함')
    d = insert_after(d, 'source', 'provenance', {'curriculum': curr, 'achievement': ach})
    save(rel, d)

TOP = {
    'regions.json': P('수록 학교 색인 (앱 내부 목록)', None, '내부 정리', 'updatedAt 필드. 학교 데이터 자체의 출처는 각 학교 파일 provenance'),
    'reference-groups.json': P('학교알리미 공시 학업성취 집계 — 서울대 수시 다수 배출 참조군(자사고·일반고)', None, '공개데이터',
                               'note·groups[].source 표기. 집계에 쓴 공시 연도는 원본에 없어 미기재'),
    'snu-analysis.json': P('서울대 수시모집 요강(2026·2027학년도)·아로리 안내 등 — sources[] 목록', 2027, '공식 문서',
                           'sources[] 링크와 updatedAt. 기준연도는 가장 최근 요강 학년도'),
    'subject-map-2015.json': P('2015 ↔ 2022 개정 교육과정 과목 대응표 (내부 정리)', None, '내부 정리', 'note 필드'),
    'research/subjects.json': P('과목별 탐구 주제·설계 (내부 작성) · 도서·논문은 검색으로 실재 확인한 것만', None, '내부 정리', 'note "도서·논문은 검색으로 실재 확인된 항목만 수록"'),
    'majors/index.json': P('계열별 권장 과목·탐구 주제 (내부 정리) · 추천 도서는 검색 확인(resources[].verified)', None, '내부 정리', '계열 파일 전체(majors/*.json)에 적용'),
    'programs/index.json': P('학과별 핵심·권장 과목·탐구 주제 — 기존 35개 학과는 내부 정리, P5 추가 11개 학과는 대학 공개 가이드(학과 파일 subjectBasis) · 추천 도서는 검색 확인(resources[].verified)', None, '내부 정리', '학과 파일 전체(programs/*.json)에 적용. P5 학과는 subjectBasis 에 대학·문서·쪽. tools/build-programs.mjs 가 다시 만들어도 유지'),
}
for rel, prov in TOP.items():
    d = json.load(open(os.path.join(ROOT, rel), encoding='utf8'))
    save(rel, insert_after(d, 'schemaVersion', 'provenance', prov))
print('ok')
