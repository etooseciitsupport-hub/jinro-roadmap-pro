# jinro-dash 최신본의 학교 자료를 PRO 형식으로 바꿔 넣는 도구 (PRO에 이미 있는 학교는 건드리지 않는다)
#
# 사용법: python3 -I tools/import-dash.py <jinro-dash 폴더> [--write]
#   --write 가 없으면 무엇이 들어올지만 보여 준다. 다시 돌리면 이 도구로 넣은 학교만 새로 바꾼다.
import collections, json, os, re, sys, unicodedata

SRC = sys.argv[1].rstrip('/') + '/data/'
WRITE = '--write' in sys.argv
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data') + '/'
AT = '2026-12-28'
ORIGIN = 'jinro-dash v8.4'
FIX_SCHOOL = {'남창고': '남창고등학교'}
AUTO = '자동 정리'

load = lambda p: json.load(open(p, encoding='utf-8'))
base = lambda n: re.sub(r'\(.*?\)', '', n).strip()


def key(s):
    s = unicodedata.normalize('NFKC', s)
    return re.sub(r'(?<=[가-힣)])I$', '1', re.sub(r'(?<=[가-힣)])II$', '2', re.sub(r'[\s·ㆍ・⋅∙‧.,]', '', s)))


def clean(s):
    return re.sub('[\ud7b0-\ud7ff\u1100-\u11ff]', '', s.replace('시스테\ud7e0', '시스템')).strip()


def schools(regions):
    for sd in regions['sido']:
        for sg in sd['sigungu']:
            for sc in sg['schools']:
                yield sd, sg, sc


src, dst = load(SRC + 'regions.json'), load(OUT + 'regions.json')
kept = []
for sd, sg, sc in schools(dst):
    doc = load(OUT + sc['path'])
    if not doc.get('importedFrom'):
        kept.append((sd, sg, sc, doc))

# 과목 표기는 PRO에 이미 있는 이름을 따르고, 처음 보는 과목은 가장 많이 쓰인 표기로 모은다
votes = collections.defaultdict(collections.Counter)
for *_, doc in kept:
    for t in doc['tracks']:
        for p in t['phases']:
            for o in p['options']:
                votes[key(o['subject'])][o['subject']] += 10000
docs = [(sd, sg, sc, load(SRC + sc['path'])) for sd, sg, sc in schools(src)]
for *_, doc in docs:
    for t in doc['tracks']:
        for p in t['phases']:
            for o in p['options']:
                votes[key(clean(o['subject']))][clean(o['subject'])] += 1
canon = {k: max(c.items(), key=lambda z: (z[1], ' ' in z[0], z[0]))[0] for k, c in votes.items()}
name = lambda s: canon.get(key(clean(s)), clean(s))


def options(opts):
    seen, out = set(), []
    for o in opts:
        n = name(o['subject'])
        if n in seen:
            continue
        seen.add(n)
        out.append({'subject': n, 'area': o['area'], 'category': o['category'], 'credits': o.get('credits')})
    return out


def gap(p, opts):
    """읽은 묶음의 학점이 학생이 고를 학점보다 뚜렷이 적으면 못 읽은 묶음이 있다고 본다 (원본 앱과 같은 기준)"""
    cr = {o['subject']: o['credits'] or 3 for o in opts}
    for i in (1, 2):
        got = sum(g['pick'] * sum(cr.get(name(n), 3) for n in g['subjects']) / len(g['subjects']) / (1 if g.get('sem') else 2)
                  for g in p['groups'] if g.get('sem') in (i, None))
        if got < (p['choiceCredits'][i - 1] - 3 if p.get('choiceCredits') else 9):
            return True
    return False


def phases(t):
    out, info = [], {}
    for p in t['phases']:
        opts, g = options(p['options']), p['grade']
        if not opts:
            continue
        by = {o['subject']: o for o in opts}
        used, sems = set(), collections.Counter()
        for q in p.get('groups') or []:
            sems[q.get('sem')] += 1
        idx = collections.Counter()
        for q in p.get('groups') or []:
            s = q.get('sem')
            idx[s] += 1
            names = list(dict.fromkeys(name(n) for n in q['subjects']))
            used |= set(names)
            mark = ' ' + chr(64 + idx[s]) if sems[s] > 1 else ''
            when = f'{s}학기' if s else '1년'
            out.append({'phaseId': f"g{g}-{s or 'y'}-{idx[s]}", 'label': f"{g}학년 {when} 선택{mark} (택{q['pick']})", 'grade': g,
                        'semesters': [s] if s else [1, 2], 'requiredPickCount': q['pick'], 'totalCredits': None,
                        'options': [by[n] for n in names]})
        rest = [o for o in opts if o['subject'] not in used]
        if rest:
            label = '학년 미표기 과목' if g is None else f'{g}학년 그 밖의 과목' if used else f'{g}학년 과목 (고르는 수 미확인)'
            out.append({'phaseId': f'g{g}-rest', 'label': p['label'] if g is None else label, 'grade': g, 'open': True,
                        'requiredPickCount': None, 'totalCredits': None, 'options': rest})
        if g:
            info[g] = p.get('requiredPickCount') and 'full' or ('none' if not used else 'partial' if gap(p, opts) else 'full')
    for g in (2, 3):      # 과목이 너무 적으면 표의 일부만 읽은 것이다 — 고를 수를 안다고 하지 않는다
        n = len({o['subject'] for p in out if p['grade'] == g for o in p['options']})
        if n < 8 and any(p['grade'] for p in out):
            info[g] = 'thin' if n else 'miss'
    return out, info


def convert(sd, sg, sc, d):
    tracks = []
    for t in d['tracks']:
        if t.get('curriculum') == '2015':
            continue
        ph, info = phases(t)
        if not ph:
            continue
        nt = {'trackId': t['trackId'], 'label': t['label']}
        y = re.search(r'(20\d\d)(?:학년도)? 입학생', t['label'])
        if y:
            nt['cohort'] = int(y[1])
        if t.get('note'):
            nt['notes'] = [t['note']]
        if t.get('pickRules'):
            nt['rules'] = t['pickRules']      # 편제표에 적힌 학교별 선택 규칙
        if re.search('빠져 있|1학기', t.get('note', '') + t['label']) or {'thin', 'miss'} & set(info.values()):
            nt['partialTable'] = True         # 과목 목록이 일부뿐일 수 있다 — '미개설'이라고 단정하면 안 된다
        nt['pickInfo'] = {str(k): v for k, v in sorted(info.items())}
        nt['phases'] = ph
        tracks.append(nt)
    if not tracks:
        return None
    cp, sa = d.get('creditPlan') or {}, d.get('subjectAchievement')
    year = re.search(r'(20\d\d) 공시', d['source']) or re.search(r'(20\d\d)', d['source'])
    ach = re.search(r'(20\d\d)학년도', (sa or {}).get('source', ''))
    out = {
        'schemaVersion': '4.1', 'schoolId': d['schoolId'], 'name': FIX_SCHOOL.get(d['name'], d['name']), 'schoolType': d['schoolType'],
        'region': {'sido': sd['name'], 'sigungu': sg['name']}, 'source': d['source'], 'importedFrom': ORIGIN,
        'provenance': {
            'curriculum': {'source': '학교알리미 「교육과정 편성·운영(2-가)」 첨부 편제표', 'baseYear': int(year[1]) if year else None, 'confidence': AUTO,
                           'evidence': f"{ORIGIN} 학교 파일의 출처 표기 「{d['source']}」 · 신뢰도 「{d.get('confidence') or '미기재'}」. 원본 문서와 하나씩 대조하지 않음", 'recordedAt': AT},
            'achievement': {'source': '학교알리미 「교과별 학업성취 사항」 공시', 'baseYear': int(ach[1]) if ach else None,
                            'confidence': '공개데이터' if sa else AUTO,
                            'evidence': f"{ORIGIN} 학교 파일의 출처 표기 「{sa['source']}」" if sa else f'{ORIGIN}에 이 학교의 학업성취가 없음', 'recordedAt': AT},
        },
        'referenceGroup': None, 'programs': [],
        'professionalSubjects': d.get('professionalSubjects') or [], 'tracks': tracks,
    }
    if cp.get('byGrade'):
        out['creditPlan'] = {'source': cp['source'], 'byGrade': {
            g: [{**{k: o.get(k) for k in ('area', 'category', 'credits')}, 'subject': '한국사2' if key(o['subject']) == '한국사2' else name(o['subject'])} for o in a]
            for g, a in cp['byGrade'].items()}}
    if sa:
        for r in sa['rows']:
            r['subject'] = clean(r['subject'])
            for s in ('sem1', 'sem2'):
                if r.get(s):
                    r[s] = {k: r[s].get(k) for k in ('avg', 'A', 'B')}
        out['subjectAchievement'] = sa
        m = d.get('metrics')
        if m:
            out['metrics'] = m
    return out


have = {(sd['name'], base(sc['name'])) for sd, sg, sc, _ in kept}
have |= {('대전광역시', '유성여자고등학교')}      # PRO에서는 '충청권' 아래에 있던 학교
new, skipped = [], []
for sd, sg, sc, d in docs:
    if (sd['name'], base(sc['name'])) in have:
        continue
    doc = convert(sd, sg, sc, d)
    (new if doc else skipped).append((sd, sg, sc, doc))

# 학교 목록: 원본의 시도·시군구 순서에 PRO 학교를 제자리에 넣는다
tree = collections.OrderedDict()
for sd in src['sido']:
    tree[sd['name']] = {'name': sd['name'], 'dir': sd['dir'], 'sigungu': collections.OrderedDict((g['name'], {'name': g['name'], 'dir': g['dir'], 'schools': []}) for g in sd['sigungu'])}
moved = []
for sd, sg, sc, doc in kept:
    a, b = sd['name'], sg['name']
    if a == '충청권':
        a, b = '대전광역시', '유성구'
        doc['region'] = {'sido': a, 'sigungu': b}
        moved.append((sc['path'], doc))
    tree[a]['sigungu'].setdefault(b, {'name': b, 'dir': sg['dir'], 'schools': []})['schools'].append(sc)
for sd, sg, sc, doc in new:
    tree[sd['name']]['sigungu'][sg['name']]['schools'].append(
        {'schoolId': sc['schoolId'], 'name': doc['name'], 'type': sc['type'], 'path': sc['path'], 'hasAchievement': 'subjectAchievement' in doc, 'auto': True,
         **({'lack': lk} if (lk := [g for g in (2, 3) if all(t['pickInfo'].get(str(g)) in ('thin', 'miss') for t in doc['tracks'])]) else {})})
sido = []
for s in tree.values():
    gs = [{**g, 'schools': sorted(g['schools'], key=lambda x: x['name'])} for g in s['sigungu'].values() if g['schools']]
    sido.append({**s, 'sigungu': gs})
dst['sido'] = sido

grade = collections.Counter(min((v for t in d['tracks'] for v in t['pickInfo'].values()), key=['miss', 'thin', 'none', 'partial', 'full'].index, default='none') for *_, d in new)
print('기존 유지', len(kept), '새로', len(new), '제외', [x[2]['name'] for x in skipped])
print('택N 상태', dict(grade), '성적 있음', sum('subjectAchievement' in d for *_, d in new))
ids = [sc['schoolId'] for _, _, sc in schools(dst)]
assert len(ids) == len(set(ids)) == len(kept) + len(new)
assert not {sc['path'] for _, _, sc, _ in kept} & {sc['path'] for _, _, sc, _ in new}, '기존 학교 파일과 경로가 겹칩니다'
if WRITE:
    dump = lambda p, o: (os.makedirs(os.path.dirname(OUT + p) or OUT, exist_ok=True), open(OUT + p, 'w', encoding='utf-8').write(json.dumps(o, ensure_ascii=False, separators=(',', ':')) + '\n'))
    for *_, sc, doc in new:
        dump(sc['path'], doc)
    for p, doc in moved:
        open(OUT + p, 'w', encoding='utf-8').write(json.dumps(doc, ensure_ascii=False, indent=2) + '\n')
    dump('regions.json', dst)
    print('저장했습니다')
