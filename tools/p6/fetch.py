# 서울 2026학년도 편제 문서를 드라이브에서 복사 — manifest.json 에 학교·파일명·로컬 경로 기록
from ext import *
import hashlib
O=W+'/seoul'; os.makedirs(O,exist_ok=True)
info={N(n):(c,g,t,cat) for c,n,g,t,cat in db.execute("select neis_code,school_name,sigungu,hs_type,category from school_directory where included=1 and sido like '서울%'")}
jobs=[(s,f) for (r,s),fs in docs('서울').items() for f in fs if s in info]
def one(j):
    s,f=j; q=f'{O}/{hashlib.md5((s+f).encode()).hexdigest()[:12]}.{f.rsplit(".",1)[-1].lower()}'
    if not os.path.exists(q):
        p=path('서울',s,f)
        if not p: return s,f,None
        for _ in range(3):
            try: shutil.copyfile(p,q+'.t'); os.rename(q+'.t',q); break
            except OSError as e: err=e
        else: return s,f,None
    return s,f,q
path('서울','x','x')
with ThreadPoolExecutor(12) as ex: res=list(ex.map(one,jobs))
m={s:{'info':info[s],'files':[]} for s in info}
for s,f,q in res: m[s]['files'].append([f,q])
json.dump(m,open(W+'/manifest.json','w'),ensure_ascii=False,indent=1)
print('학교',len(m),'문서',len(res),'실패',[x[:2] for x in res if not x[2]],'문서 없는 학교',[s for s in m if not m[s]['files']])
