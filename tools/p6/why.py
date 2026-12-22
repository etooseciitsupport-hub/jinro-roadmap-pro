# 실패 학교별 핵심 원인 한 줄
import json,pickle,re,collections,sys
st=json.load(open('stat.json')); res=pickle.load(open('res.pkl','rb'))
for s,v in st.items():
    if v=='통과': continue
    c=[p for p in res[s] if p['cohort'] in(2026,None)] or res[s]
    if not c: print(s,v,'| 표 없음'); continue
    p=min(c,key=lambda p:len(p['bad'])+(p['cohort']!=2026)*3); print(s,v,p['cohort'],p['file'].rsplit('.')[-1],'p',p['page'],'고정',len(p['fixed']),[(g['n'],g['credits'],len(g['options'])) for g in p['groups']][:6],'|',len(p['bad']),p['bad'][:2])
