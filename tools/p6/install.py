# 만든 학교 파일을 앱 폴더에 넣고 색인을 고친다 (기존에 손으로 넣은 학교는 건드리지 않음)
import json,shutil,os,glob
from ext import APP
R=os.path.dirname(APP); o=json.load(open('out/reg.json')); r=json.load(open(R+'/regions.json')); sd=r['sido'][0]
new={x['path'] for L in o['reg'].values() for x in L}
for p in glob.glob(APP+'/seoul/*/*.json'):
    q=os.path.relpath(p,R)
    if q.rsplit('-',1)[-1][:-5].isdigit() and q not in new: os.unlink(p); print('뺌',q)
for g in sd['sigungu']: g['schools']=[x for x in g['schools'] if not x['schoolId'].split('-')[-1].isdigit()]
for gu,L in o['reg'].items():
    g=next((x for x in sd['sigungu'] if x['name']==gu),None)
    if not g: g={'name':gu,'dir':o['gu'][gu],'schools':[]}; sd['sigungu'].append(g)
    g['schools']=sorted(g['schools']+L,key=lambda x:x['name'])
    for x in L: os.makedirs(os.path.dirname(f"{R}/{x['path']}"),exist_ok=True); shutil.copyfile('out/'+x['path'],f"{R}/{x['path']}")
sd['sigungu']=sorted([g for g in sd['sigungu'] if g['schools']],key=lambda x:(x['name']!='강남구',x['name'])); r['updatedAt']='2026-12'
json.dump(r,open(R+'/regions.json','w'),ensure_ascii=False,indent=2); print('등록',sum(len(g['schools']) for g in sd['sigungu']))
