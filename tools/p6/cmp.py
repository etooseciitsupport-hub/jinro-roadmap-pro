# 앱에 이미 있는 학교와 대조
import json,glob,pickle,re,collections
from ext import norm,APP
res=pickle.load(open('res.pkl','rb')); st=json.load(open('stat.json'))
for p in sorted(glob.glob(APP+'/seoul/**/*.json',recursive=True)):
    d=json.load(open(p)); nm=re.sub(r'\(.*','',d['name']); s=next((x for x in res if x.startswith(nm[:4]) and (len(nm)<6 or x[:5]==nm[:5])),None) if '단국' not in nm else '단국대학교사범대학부속고등학교'
    for co in (2026,2025):
        g=[x for x in res.get(s,[]) if not x['bad'] and x['cohort']==co]
        if not g: continue
        x=g[0]; T=d['tracks'][0]
        for gr in (2,3):
            a={norm(o['subject']) for ph in T['phases'] if ph['grade']==gr for o in ph['options']}; na=sum(ph['requiredPickCount'] or 0 for ph in T['phases'] if ph['grade']==gr)
            b={norm(o['subject']) for q in x['groups'] if q['sems'][0][0]==gr for o in q['options']}; nb=sum(q['n']*(1 if q.get('span')=='year' else len(q['sems'])) for q in x['groups'] if q['sems'][0][0]==gr)
            print(nm,co,f'{gr}학년 앱 {len(a)}과목 택{na} / 추출 {len(b)} 택{nb} | 앱에만 {sorted(a-b)[:8]} | 추출에만 {sorted(b-a)[:8]}')
    if not any(not x['bad'] and x['cohort'] in(2026,2025) for x in res.get(s,[])): print(nm,'→',st.get(s))
