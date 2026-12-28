#!/usr/bin/env python3
"""원본(jinro-dash v8.6)의 학교별 선택 규칙 문구와 '학생이 고를 학점'을 PRO 학교 파일에 옮긴다.

실행: python3 tools/import-dash-rules.py <jinro-dash 폴더>
  - tracks[].rules          편제표에 적힌 선택 규칙 (원본 pickRules)
  - tracks[].choiceCredits  {"2": [1학기, 2학기], "3": [...]}  편제표에 과목 수 대신 학점만 적힌 경우
짝은 과정 ID가 같거나 입학연도가 같은 과정으로만 맞춘다. 이미 rules가 있는 과정은 건드리지 않는다.
"""
import glob
import json
import re
import sys

src = sys.argv[1].rstrip('/') + '/data/schools/'
pro = {}
for path in glob.glob('data/schools/**/*.json', recursive=True):
    text = open(path, encoding='utf-8').read()
    doc = json.loads(text)
    pro[(doc['region']['sido'], doc['name'])] = (path, text, doc)

stats = {'rules': 0, 'credits': 0, 'files': 0}
for path in glob.glob(src + '**/*.json', recursive=True):
    org = json.load(open(path, encoding='utf-8'))
    hit = pro.get((org['region']['sido'], org['name']))
    if not hit:
        continue
    out, text, doc = hit
    changed = False
    for t in org['tracks']:
        credits = {str(p['grade']): p['choiceCredits'] for p in t['phases'] if p.get('choiceCredits') and p.get('grade')}
        rules = [r.strip() for r in t.get('pickRules') or [] if r.strip()]
        if not credits and not rules:
            continue
        year = re.search(r'(20\d\d) 입학생', t['label'])
        same = [x for x in doc['tracks'] if x['trackId'] == t['trackId']]
        note = ''
        if not same and year:
            same = [x for x in doc['tracks'] if x.get('cohort') == int(year.group(1))]
            note = ' (과정 구분 없이 적힌 규칙)' if len(same) > 1 else ''
        if not same and not year and t.get('curriculum') == '2022':
            same = [x for x in doc['tracks'] if x.get('curriculum', '2022') == '2022']
            note = ' (입학연도를 알 수 없는 편제표에 적힌 규칙)'
        for x in same:
            if rules and not x.get('rules'):
                x['rules'] = [r + note for r in rules]
                stats['rules'] += 1
                changed = True
            # Credits are only safe when the table is certainly the same one
            if credits and not note and x.get('choiceCredits') != credits:
                x['choiceCredits'] = credits
                stats['credits'] += 1
                changed = True
    if changed:
        compact = '\n' not in text.strip()
        body = json.dumps(doc, ensure_ascii=False, separators=(',', ':')) if compact else json.dumps(doc, ensure_ascii=False, indent=2)
        open(out, 'w', encoding='utf-8').write(body + ('\n' if text.endswith('\n') else ''))
        stats['files'] += 1
print(stats)
