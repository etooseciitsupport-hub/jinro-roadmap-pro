# 표본 추출 실험 — 형식별로 과목명이 얼마나 읽히는지 재고, 앱에 있는 학교는 기존 편제와 대조
import sqlite3, os, re, sys, json, glob, random, shutil, unicodedata, zipfile, zlib, struct, subprocess, collections
from concurrent.futures import ThreadPoolExecutor
N=lambda s: unicodedata.normalize('NFC', s); K=lambda s: re.sub(r'[^0-9A-Za-z가-힣]','',N(s))
# 원본 폴더·작업 폴더는 컴퓨터마다 달라 환경변수로 받는다 (개인 경로는 저장소에 적지 않는다)
#   P6_SRC=편제 원본 폴더(schoolinfo-outputs_2025)  P6_WORK=작업 폴더(내려받은 문서·중간 결과)
W=os.environ.get('P6_WORK') or os.getcwd(); A=os.environ.get('P6_SRC','')
APP=os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','data','schools'))
norm=lambda s: re.sub(r'[\s·ㆍ・⋅]','',N(s)).replace('Ⅰ','I').replace('Ⅱ','II').replace('Ⅲ','III')
app={}; vocab=set()
for p in glob.glob(APP+'/**/*.json',recursive=True):
    d=json.load(open(p)); 
    if '유성' in d['name']: continue
    s={norm(o['subject']) for t in d['tracks'] for ph in t['phases'] for o in ph['options']}
    app[re.sub(r'\(.*','',d['name'])]=s; vocab|=s
vocab={v for v in vocab if len(v)>=3}
BAD=re.compile('학사일정|학사력|학사운영|연간계획|창의적|평가결과|평가 결과|교과서|자율시간|봉사|동아리|진로활동')
def text(p):
    e=p.rsplit('.',1)[-1].lower()
    try:
        if e=='pdf': return subprocess.run(['pdftotext','-layout',p,'-'],capture_output=True,text=True,timeout=50).stdout
        if e in('xlsx','xlsm'):
            import openpyxl; wb=openpyxl.load_workbook(p,data_only=True,read_only=True)
            return '\n'.join('\t'.join(str(c) for c in r if c is not None) for ws in wb for r in ws.iter_rows(values_only=True,max_row=400,max_col=60))
        if e=='hwpx':
            z=zipfile.ZipFile(p); return '\n'.join(re.sub(r'<[^>]+>','',re.sub(r'</hp:p>','\n',z.read(n).decode('utf8','ignore'))) for n in sorted(z.namelist()) if re.search(r'section\d+\.xml$',n))
        if e=='hwp':
            import olefile; o=olefile.OleFileIO(p); comp=o.openstream('FileHeader').read()[36]&1; out=[]
            for s in sorted((x for x in o.listdir() if x[0]=='BodyText'),key=lambda x:int(re.sub(r'\D','',x[1]))):
                b=o.openstream(s).read(); b=zlib.decompress(b,-15) if comp else b; i=0
                while i<len(b):
                    h=struct.unpack_from('<I',b,i)[0]; i+=4; tag,l=h&1023,h>>20
                    if l==4095: l=struct.unpack_from('<I',b,i)[0]; i+=4
                    if tag==67:
                        d=b[i:i+l]; j=0; t=[]
                        while j+1<len(d):
                            c=d[j]|d[j+1]<<8
                            if c in(0,10,13) or c>=32 or 24<=c<=31: t.append(chr(c) if c>=32 else ' '); j+=2
                            else: j+=16
                        out.append(''.join(t))
                    i+=l
            return '\n'.join(out)
    except Exception as x: return 'ERR '+type(x).__name__+str(x)[:60]
    return ''
idx={}
def path(r,s,f):
    p=f'{A}/{r}/downloads/{s}/{f}'
    for q in (p,unicodedata.normalize('NFD',p)):
        if os.path.exists(q): return q
    if r not in idx: idx[r]=[(K(x),x) for x in os.listdir(f'{A}/{r}/downloads_flat')]
    k=K(f); c=[x for kk,x in idx[r] if k in kk and K(s) in kk] or [x for kk,x in idx[r] if k in kk]
    return f'{A}/{r}/downloads_flat/{c[0]}' if c else None
db=sqlite3.connect(W+'/app.sqlite3')
def docs(region,where='',args=()):
    g=collections.defaultdict(set)
    for r,s,f in db.execute("select region,school_name,file_name from downloaded_files where item_name like '학교교육과정%' and target_year='2026' and region=? "+where,(region,)+tuple(args)):
        if not BAD.search(N(f)): g[(N(r),N(s))].add(N(f))
    return g
def run(job):
    (r,s),fs=job; best=(-1,'','')
    for f in sorted(fs)[:5]:
        p=path(r,s,f)
        if not p: continue
        q=f'{W}/f/{abs(hash((r,s,f)))}.{f.rsplit(".",1)[-1]}'; 
        try: shutil.copyfile(p,q)
        except Exception as x: continue
        t=text(q); n=norm(t); h={v for v in vocab if v in n}
        if len(h)>best[0]: best=(len(h),f,'ERR' if t.startswith('ERR') else ('택' if re.search(r'택\s*\d|\d\s*택|\(\s*택',t) else '-'),h)
    return (r,s),best
if __name__=='__main__':
    os.makedirs(W+'/f',exist_ok=True); random.seed(7)
    seoul=docs('서울'); jobs=[]
    known=[k for k in seoul if any(k[1].startswith(a[:4]) for a in app)]
    pick=lambda g,n: random.sample(sorted((k,v) for k,v in g.items() if k not in known),n)
    jobs=[(k,seoul[k]) for k in known]+pick(seoul,16)+pick(docs('경기남부'),12)+pick(docs('충청'),6)+pick(docs('경남'),6)
    with ThreadPoolExecutor(10) as ex: res=list(ex.map(run,jobs))
    st=collections.defaultdict(list)
    for (r,s),b in res:
        a=next((app[x] for x in app if s.startswith(x[:4]) or x.startswith(s[:4])),None) if (r,s) in known else None
        m=f' | 앱 과목 중 읽힘 {len([x for x in a if x in b[3]]) if len(b)>3 else 0}/{len([x for x in a if len(x)>=3])}' if a else ''
        st[b[1].rsplit('.',1)[-1]].append(b[0]); print(f'{b[0]:4d} {b[2]:3s} {r} {s} {b[1][:46]}{m}')
    print({k:(len(v),sum(x>=30 for x in v)) for k,v in st.items()},'= (표본, 과목 30개 이상 읽힘)')
