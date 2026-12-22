# 제외어 때문에 빠졌던 세 학교 문서 추가
from ext import *
import hashlib
m=json.load(open(W+'/manifest.json')); O=W+'/seoul'
F={'강서고등학교':'교육과정,학사일정,창체활동 공시(2026)-최종.pdf','보성고등학교':'2026학년도 학교교육과정 편성.운영계획, 연간학사일정, 창의적체험활동운영계획.hwp','진선여자고등학교':'2026학년도 진선여자고등학교 학교교육교육과정 편성 운영 및 평가 계획 및 연간학사일정.zip'}
for s,f in F.items():
    p=path('서울',s,f); print(s,p and os.path.getsize(p))
    if not p: continue
    h=hashlib.md5((s+f).encode()).hexdigest()[:12]
    if f.endswith('.zip'):
        z=zipfile.ZipFile(p); 
        for i,n in enumerate(z.infolist()):
            try: nm=n.filename.encode('cp437').decode('cp949')
            except Exception: nm=n.filename
            print('  ',nm,n.file_size)
            e=nm.rsplit('.',1)[-1].lower()
            if e in('pdf','hwp','hwpx','xlsx') and n.file_size<60e6 and not re.search('학사일정',nm):
                q=f'{O}/{h}{i}.{e}'; open(q,'wb').write(z.read(n)); m[s]['files'].append([os.path.basename(nm),q])
    else:
        q=f'{O}/{h}.{f.rsplit(".",1)[-1]}'; shutil.copyfile(p,q); m[s]['files'].append([f,q])
json.dump(m,open(W+'/manifest.json','w'),ensure_ascii=False,indent=1)
