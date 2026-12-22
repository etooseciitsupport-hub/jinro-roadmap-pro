# 검사를 통과한 편제표 → 앱 학교 파일. 통과하지 못한 학교는 이유와 함께 '확인 필요' 목록으로 뺀다
import json,pickle,re,collections,sys,os
from names import key,build as canon_build,judge
from conv import S,W
from ext import APP
import glob
OUT=sys.argv[1] if len(sys.argv)>1 else W+'/out'; DAY='2026-12-22'
EYE={('덕수고등학교',2026),('환일고등학교',2026),('배화여자고등학교',2026)}   # 글자 위치 검사만 걸렸고, 원본 쪽 그림과 묶음을 눈으로 모두 대조한 곳
SKIP={('송곡고등학교','a')}      # 원본 그림과 대조: a 방식만 이웃한 두 과목명이 붙어 읽혔고 b·c는 원본과 같다
res=pickle.load(open(W+'/res.pkl','rb')); man=json.load(open(W+'/manifest.json')); st=json.load(open(W+'/stat.json')); ach=json.load(open(W+'/ach.json'))
GU=dict(zip('강남구 강동구 강북구 강서구 관악구 광진구 구로구 금천구 노원구 도봉구 동대문구 동작구 마포구 서대문구 서초구 성동구 성북구 송파구 양천구 영등포구 용산구 은평구 종로구 중구 중랑구'.split(),
 'gangnam gangdong gangbuk gangseo gwanak gwangjin guro geumcheon nowon dobong dongdaemun dongjak mapo seodaemun seocho seongdong seongbuk songpa yangcheon yeongdeungpo yongsan eunpyeong jongno jung jungnang'.split()))
OLD15=re.compile(r'[가-힣A-Za-z0-9]*(?:물리학|화학|생명과학|지구과학)(?:Ⅱ|II)$|^(?:생활과윤리|사회문화|한국지리|세계지리|언어와매체|화법과작문|심화국어|동아시아사|정치와법|미적분|영어회화|고전읽기|수학1|수학2|여행지리)$')
def AR(a,n=''):
    if re.search('한문|한자',n): return '한문'
    if a and a.startswith('제2외국어'): return '제2외국어'
    if a and a.startswith('기술'): return '정보' if re.search('정보|인공지능|데이터|소프트웨어|프로그래|알고리즘|컴퓨터|사물 ?인터넷|코딩|피지컬|게임|웹',n) else '기술'
    return a
OLDF=[p for p in glob.glob(APP+'/**/*.json',recursive=True) if not json.load(open(p))['schoolId'].split('-')[-1].isdigit()]
canon=canon_build(res,[x for v in res.values() for x in v if not x['bad'] and x['cohort'] in(2025,2026)])
# 유형·교과가 비어 있는 과목은 다른 학교 문서의 다수 표기로만 채운다
VC,VA=collections.defaultdict(collections.Counter),collections.defaultdict(collections.Counter); ROWA=collections.defaultdict(collections.Counter)
for v in res.values():
    for x in v:
        if x['bad'] or x['cohort'] not in(2025,2026): continue
        for o in x['fixed']+[o for q in x['groups'] for o in q['options']]:
            if o['category']: VC[key(o['subject'])][o['category']]+=1
            if o['area']: VA[key(o['subject'])][AR(o['area'],o['subject'])]+=1
for p in OLDF:
    d=json.load(open(p))
    if d['schoolId'].count('-')>=2 and d['schoolId'].split('-')[-1].isdigit(): continue
    for r in ((d.get('subjectAchievement') or {}).get('rows') or []): ROWA[key(r['subject'])][r['areaGroup']]+=1
APPA={}
for p in OLDF:
    d=json.load(open(p))
    if d['schoolId'].split('-')[-1].isdigit(): continue
    for t in d['tracks']:
        for ph in t['phases']:
            for o in ph['options']: APPA.setdefault(key(o['subject']),o['area'])
top=lambda c,k:c[k].most_common(1)[0][0] if k in c else None
def kind(x):
    """과정 이름 — 문서 제목에 적힌 대로만"""
    t=x['head'][:60] if re.search('과정|중점|개방',x['head'][:60]) and re.search(r'20\d\d',x['head'][:60]) else x['pre'][-60:]
    c=[(t.rfind(w),n) for w,n in(('과학중점','과학중점과정'),('일반','일반과정'),('개방','일반과정')) if w in t]
    c=[z for z in c if z[0]>=0]
    return max(c)[1] if c else '일반과정'
def composite(x):
    tail=re.split(r'20[12]\d',x['pre'][-70:])[-1]
    if re.search(r'각\s*학년|전학년|종합',tail): return '세 학년을 합친 표'
    old=[o['subject'] for o in x['fixed']+[o for q in x['groups'] for o in q['options']] if OLD15.match(key(o['subject'])) and not key(o['subject']) in('여행지리',)]
    return f'2015 개정 과목이 섞임: {old[:4]}' if old else None
def opt(o,per):
    k=key(o['subject']); return {'subject':o['name'],'area':APPA.get(k) or AR(o['area'],o['name']) or top(VA,k),'category':o['category'] or top(VC,k),'credits':(lambda c:int(c) if c and c==int(c) else c)(o['credits'] or per)}
def phases(x):
    out=[]
    for g in (2,3):
        qs=[q for q in x['groups'] if q['sems'][0][0]==g]; sets=[{key(o['subject']) for o in q['options']} for q in qs]; par=list(range(len(qs)))
        def f(i):
            while par[i]!=i: i=par[i]
            return i
        for i in range(len(qs)):
            for j in range(i):
                if False: par[f(i)]=f(j)      # 겹치는 과목이 있어도 학기는 나눠 둔다 — 두 번 세지 않는 일은 앱(phasePicks)이 맡는다
        cl=collections.OrderedDict()
        for i in range(len(qs)): cl.setdefault(f(i),[]).append(qs[i])
        L=[]
        for c in cl.values():
            c.sort(key=lambda q:q['sems']); need=cred=0; bits=[]; seen={}
            for q in c:
                yr=q.get('span')=='year' and len(q['sems'])==2; mul=1 if yr else len(q['sems']); need+=q['n']*mul; cred+=q['credits']*len(q['sems'])
                sm=[s[1] for s in q['sems']]
                bits.append((sm[0] if len(sm)==1 else 0, f"1·2학기 이어 듣기 택{q['n']}" if yr else f"1·2학기 각 택{q['n']}" if len(sm)==2 else f"{sm[0]}학기 택{q['n']}"))
                for o in q['options']: seen.setdefault(key(o['subject']),opt(o,q['per']))
            sems={s[1] for q in c for s in q['sems']}
            L.append((min(sems) if len(sems)==1 else 0,need,cred,[b[1] for b in bits],list(seen.values()),sems,c))
        L.sort(key=lambda z:(z[0],-z[1]))
        for i,(_,need,cred,bits,ops,sems,c) in enumerate(L):
            ars={o['area'] for o in ops}; what=(next(iter(ars)) if len(ars)==1 and None not in ars else '선택')
            lab=f"{g}학년 {next(iter(sems))}학기 {what} (택{need})" if len(sems)==1 and len(c)==1 else f"{g}학년 {what} ({' · '.join(bits)})"
            m=re.search(r'택\s*(\d)\s*또는\s*택?\s*(\d)',c[0]['text']) if len(c)==1 else None
            if m: lab=lab.replace(f'(택{need})',f'(택{m[1]} 또는 택{m[2]})')
            cr=int(cred) if cred==int(cred) else cred
            out.append({'phaseId':f'g{g}-{i+1}','label':lab,'grade':g,'semesters':sorted(sems),'requiredPickCount':need,'totalCredits':cr,'options':ops})
    return out
def plan(x,src):
    by={}
    for g in(1,2,3):
        d=collections.OrderedDict()
        for o in sorted((o for o in x['fixed'] if o['sem'][0]==g),key=lambda o:o['sem']):
            k=key(o['subject']); r=opt(o,None); r['credits']=o['cr']+ (float(d[k]['credits']) if k in d else 0); d[k]=r
        by[str(g)]=[dict(r,credits=f"{float(r['credits']):g}",area=r['area'] or '기타') for r in d.values()]
    notes=[f"1학년 {'·'.join(str(s[1]) for s in q['sems'])}학기 택{q['n']} ({', '.join(o['name'] for o in q['options'])})" for q in x['groups'] if q['sems'][0][0]==1]
    return {'source':src,'byGrade':by,**({'pickNotes':notes} if notes else {})}
def achieve(name):
    n0=re.sub('등학교$','',name); a=ach.get(n0) or ach.get(n0.replace('여자고','여고'))
    if not a: return None,None
    rows=[]
    for g in sorted(a):
        d=collections.OrderedDict()
        for s in sorted(a[g]):
            for kd,m in a[g][s].items():
                for n,v in m.items():
                    k=key(n); ar=top(ROWA,k) or {'예술':'예체능','체육':'예체능','제2외국어':'제2외','교양':'기타','기술':'기타','정보':'기타','한문':'제2외'}.get(top(VA,k) or '',top(VA,k)) or ('예체능' if kd=='elective' else None)
                    if n.startswith('한국사'): ar='국사'
                    if ar is None and n.startswith('영어 '): ar='영어'
                    if ar is None: UNK[n]+=1; ar='기타'
                    r=d.setdefault(n,{'grade':g,'area':ar,'areaGroup':ar,'subject':n,'credits':None,'sem1':None,'sem2':None})
                    r['sem'+s]={k2:v[k2] for k2 in('avg','A','B') if v.get(k2) is not None}
        rows+=d.values()
    mb={}
    for ar in('국어','수학','영어','과학','사회'):
        vs=[r[s] for r in rows if r['areaGroup']==ar for s in('sem1','sem2') if r[s]]
        av=[v['avg'] for v in vs if 'avg' in v]; aa=[v['A'] for v in vs if 'A' in v]
        if av and aa: mb[ar]={'avg':round(sum(av)/len(av),1),'A':round(sum(aa)/len(aa),1)}
    met=None
    if len(mb)==5: met={'byArea':mb,'coreAvg':round(sum(v['avg'] for v in mb.values())/5,1),'coreArate':round(sum(v['A'] for v in mb.values())/5,1),'elective23':len({(r['grade'],r['subject']) for r in rows if r['grade'] in '23'}),'source':'학교알리미 공시자료 집계','confidence':'공개데이터'}
    return rows,met
import sqlite3
FOND={n:f for n,f in sqlite3.connect(W+'/app.sqlite3').execute("select school_name,fond from school_directory where sido like '서울%' and included=1")}
UNK=collections.Counter(); have=set()
for p in OLDF:
    d=json.load(open(p)); 
    if not d['schoolId'].split('-')[-1].isdigit(): have.add(re.sub(r'\(.*','',d['name']).replace('단국대사대부고','단국대학교사범대학부속고등학교'))
docs=[]; hold=[]
for s,v in sorted(res.items()):
    neis,gu,typ,cat=man[s]['info']; tr=[]; why=[]
    for co in(2026,2025):
        cand=[]
        for x in v:
            if x['cohort']!=co: continue
            if (s,x['var']) in SKIP: continue
            if s=='영신여자고등학교' and x['page'] in(11,15): continue      # 음악중점과정(쪽 머리글로 확인) — 일반과정이 아니다
            if '(관악)' in x['pre'][-80:]+x['head'][:80] or '관악' in x['file']: continue      # 관악부 학생만 듣는 별도 편제
            b=list(x['bad'])
            if (s,co) in EYE and b and all('가운데' in z for z in b): b=[]
            b=b or judge(x,canon)[0]
            c=composite(x)
            if not b and c: b=[c]
            if b: why.append((co,len(b),b[0])); continue
            miss=[o['subject'] for q in x['groups'] if q['sems'][0][0]>1 for o in q['options'] if not(o['category'] or top(VC,key(o['subject'])))]
            if miss: why.append((co,1,f'과목 유형이 문서에 없음: {miss[0]}')); continue
            cand.append(((len(judge(x,canon)[1]),sum(not o['category'] for q in x['groups'] for o in q['options'])),x))      # 과목 유형이 문서에서 읽힌 쪽을 먼저 쓴다
        cand.sort(key=lambda z:z[0]); K=collections.OrderedDict()
        for _,x in cand:
            sg=json.dumps([[q['sems'],q['n'],sorted(key(o['subject']) for o in q['options'])] for q in x['groups']],ensure_ascii=False); K.setdefault(kind(x),collections.OrderedDict()).setdefault(sg,x)
        for kd,xs in K.items():
            ex=[k for k,x in xs.items() if not x['file'].lower().endswith('.pdf')]
            if len(xs)>1 and len(ex)==1: xs=collections.OrderedDict((k,xs[k]) for k in ex)      # 칸이 그대로 들어 있는 엑셀·한글 문서가 있으면 그쪽을 따른다
            if len(xs)>1: why.append((co,1,f'같은 입학연도 표가 {len(xs)}가지로 읽힘 ({kd})')); 
            if len(xs)>1: continue
            x=next(iter(xs.values())); src=f'학교알리미 「학교교육과정 편성·운영·평가 계획」 {co}학년도 입학생 학점배당표'
            tr.append({'trackId':f"{co}-{'sci' if '중점' in kd else 'gen'}",'label':f'{kd} · {co}학년도 입학생','cohort':co,'phases':phases(x),'creditPlan':plan(x,src),'_x':x})
    if s in have:
        docs.append((s,'기존',tr)); continue
    if not any(t['cohort']==2026 for t in tr):
        w=[z for z in why if z[0]==2026]; hold.append((s,gu,typ,st[s],[f for f,_ in man[s]['files']],(min(w,key=lambda z:z[1])[2] if w else None))); continue
    rows,met=achieve(s); fs=sorted({t['_x']['file'] for t in tr}); pg=sorted({t['_x']['page'] for t in tr if t['_x']['page']})
    T='자율형공립고' if typ=='자율고' and FOND[s]=='공립' else '자율고(사립)' if typ=='자율고' else typ
    d={'schemaVersion':'4.1','schoolId':f'seoul-{GU[gu]}-{neis}','name':s,'schoolType':T,'region':{'sido':'서울특별시','sigungu':gu},'source':'학교알리미 공시 — 학교교육과정 편성·운영·평가 계획(2026학년도)',
     'provenance':{'curriculum':{'source':'학교알리미 「학교교육과정 편성·운영·평가 계획」 학점배당표','baseYear':2026,'confidence':'공개데이터','evidence':f"공시 문서 「{' / '.join(fs)}」"+(f" (표 시작 {', '.join(map(str,pg))}쪽)" if pg else '')+' 의 표를 프로그램으로 읽고, 학기별 학점 합계·택N×학점·과목 수 자동 검사를 통과함','recordedAt':DAY},
      'achievement':{'source':'학교알리미 「교과별 학업성취 사항」 공시','baseYear':2025,'confidence':'공개데이터','evidence':'교과별 학업성취 사항(2025학년도) 정리본. 기존 등록 학교의 값과 같은 자료','recordedAt':DAY} if rows else None},
     'referenceGroup':None,'programs':[],'professionalSubjects':[],'tracks':[{k:z for k,z in t.items() if k!='_x'} for t in tr],
     **({'subjectAchievement':{'source':'학교알리미 공시자료(과목별 학업성취사항)','confidence':'공개데이터','rows':rows}} if rows else {}),**({'metrics':met} if met else {})}
    docs.append((s,d,tr))
if __name__=='__main__':
    new=[d for s,d,t in docs if d!='기존']; reg=collections.defaultdict(list)
    for d in new:
        p=f"schools/seoul/{GU[d['region']['sigungu']]}/{d['schoolId']}.json"; os.makedirs(os.path.dirname(f'{OUT}/{p}'),exist_ok=True)
        json.dump(d,open(f'{OUT}/{p}','w'),ensure_ascii=False,separators=(',',':')); reg[d['region']['sigungu']].append({'schoolId':d['schoolId'],'name':d['name'],'type':d['schoolType'],'path':p,'hasAchievement':'subjectAchievement' in d})
    json.dump({'reg':reg,'gu':GU},open(OUT+'/reg.json','w'),ensure_ascii=False); json.dump(hold,open(OUT+'/hold.json','w'),ensure_ascii=False,indent=1)
    print('새 학교',len(new),'구',len(reg),'2025 있음',sum(any(t['cohort']==2025 for t in d['tracks']) for d in new),'과정 여럿',[d['name'][:5] for d in new if len({t['trackId'][5:] for t in d['tracks']})>1],'성취 없음',[d['name'] for d in new if 'metrics' not in d])
    print('보류',len(hold)); print('기존',[ (s,[t['trackId'] for t in tr]) for s,d,tr in docs if d=='기존'])
    dup=[(d['name'][:5],t['trackId'],sorted({o['subject'] for p in t['phases'] if p['grade']==2 for o in p['options']}&{o['subject'] for p in t['phases'] if p['grade']==3 for o in p['options']})) for d in new for t in d['tracks']]
    print('2·3학년 겹침',sum(bool(x[2]) for x in dup),'/',len(dup),[x for x in dup if x[2]][:12]); print('묶음 수',collections.Counter(len(t['phases']) for d in new for t in d['tracks']))
    print('성취 교과 미상',UNK.most_common(25)); print('area 없음',sum(o['area'] is None for d in new for t in d['tracks'] for p in t['phases'] for o in p['options']))
    print({a:n for a,n in collections.Counter(o['area'] for d in new for t in d['tracks'] for p in t['phases'] for o in p['options']).items()})
    print('2025만 문제',[ (h[0][:6],h[5][:60] if h[5] else None) for h in hold if h[3]=='통과'])
