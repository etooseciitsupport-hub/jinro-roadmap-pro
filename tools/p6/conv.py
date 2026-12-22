# 배당표(칸) → 입학연도·학년·학기·묶음(택N)·학점. 추정으로 채우지 않고, 맞지 않으면 문제 목록에 남긴다
import re, pickle, json, os, sys, collections, unicodedata, itertools, copy
cp=copy.deepcopy
W=os.path.dirname(os.path.abspath(__file__))
S=lambda s: re.sub(r'\s+',' ',unicodedata.normalize('NFKC',s or '').replace('･','·').replace('∙','·').replace('‧','·').replace('・','·')).strip()
Q=lambda s: re.sub(r'[\s·]','',S(s))
num=lambda s: (lambda m: float(m.group()) if m else None)(re.fullmatch(r'\d+(\.\d+)?',Q(s)))
OFF=14   # 허용 오차(pt) — 과목 한 줄 높이 안팎
ALT=re.compile(r'^[\[(<〔]\d[\])>〕]$')   # [3] = 다른 학기와 바꿔 듣는 표시(합계에 넣지 않음)
NOTE=re.compile(r'^해당없음$|교차이수함|이내로이수')      # 과목 칸에 적힌 유의사항·빈 표시
CROSS=re.compile(r'^[\[{(<〔]\s*\d\s*[\])}>〕]\s*\(?\s*택')
TYPE={'공통':'공통과목','일반':'일반선택','진로':'진로선택','융합':'융합선택'}
def header(t,g):
    """학기 칸·과목 칸을 찾는다 → {sem:{col:(학년,학기)}, sub, area, typ, cred, row}"""
    for r in range(min(t.R,14)):
        sem={}
        for c in range(t.C):
            k=g[r][c]
            if not k: continue
            x=Q(t.cells[k][2]); 
            m=re.fullmatch(r'([123])[-–.]([12])(학기)?',x) or re.fullmatch(r'([123])학년([12])학기',x)
            if m: sem[c]=(int(m[1]),int(m[2])); continue
            m=re.fullmatch(r'([12])(학기)?',x)
            if m:
                for u in range(r-1,-1,-1):
                    y=g[u][c] and re.search(r'([123])학년',Q(t.cells[g[u][c]][2]))
                    if y: sem[c]=(int(y[1]),int(m[1])); break
        if len(set(sem.values()))>=4: return r,sem
        # 학년 글자가 한쪽 칸에만 있는 경우: 학기가 1·2·1·2·1·2 로 늘어서면 순서대로 학년을 붙인다
        seq=[]
        for c in range(t.C):
            k=g[r][c]; m=k and re.fullmatch(r'([12])(학기)?',Q(t.cells[k][2]))
            if m and (not seq or seq[-1][0]!=k): seq.append((k,int(m[1]),[c]))
            elif m: seq[-1][2].append(c)
        above=' '.join(Q(t.cells[g[u][c]][2]) for u in range(max(0,r-2),r) for c in range(t.C) if g[u][c])
        if [x[1] for x in seq]==[1,2]*3 and re.search('1학년.*2학년.*3학년',above): return r,{c:(i//2+1,x[1]) for i,x in enumerate(seq) for c in x[2]}
        # 학기 글자가 한 칸에 뭉친 경우: "1학년|2학년|3학년" 칸이 각각 두 칸을 덮으면 앞=1학기, 뒤=2학기
        gr=[]
        for c in range(t.C):
            k=g[r][c]; m=k and re.fullmatch(r'([123])학년',Q(t.cells[k][2]))
            if m and k[0]==r and k[1]==c: gr.append((int(m[1]),c,t.cells[k][1]))
        if [x[0] for x in gr]==[1,2,3] and all(x[2]==2 for x in gr) and not any(re.search('학기',Q(t.cells[g[r+1][c]][2])) for c in range(t.C) if r+1<t.R and g[r+1][c] and re.fullmatch('[12]학기',Q(t.cells[g[r+1][c]][2]))): return r+1,{c+i:(n,i+1) for n,c,s in gr for i in(0,1)}
    # 학기 글자 여섯 개가 한 칸으로 뭉쳐 읽힌 경우: 비고·이수학점 칸 바로 앞 여섯 칸이 학기 칸 (학년 글자가 그 안에 순서대로 있어야 함)
    for r in range(min(t.R,14)):
        if not any(g[r][c] and re.fullmatch(r'(1학기[|]?2학기[|]?){3}',Q(t.cells[g[r][c]][2])) for c in range(t.C)): continue
        lab=lambda c:' '.join(Q(t.cells[g[u][c]][2]) for u in range(max(0,r-2),r+1) if g[u][c])
        j=next(c for c in range(t.C) if g[r][c] and re.fullmatch(r'(1학기[|]?2학기[|]?){3}',Q(t.cells[g[r][c]][2])))
        end=next((c for c in range(j+1,t.C) if re.search('비고|이수학점|학점',lab(c))),None)
        if end is None or end<8: continue
        pos=[next((c for c in range(end-6,end) if f'{n}학년' in lab(c)),None) for n in(1,2,3)]
        if not(pos==[None]*3 or (None not in pos and all((p-(end-6))//2==i for i,p in enumerate(pos)))): continue
        if any(re.search('학점|과목|유형',lab(c).replace('학점','' if c==end-6 and False else '학점')) for c in range(end-6,end)): continue
        return r,{end-6+i:(i//2+1,i%2+1) for i in range(6)}
    return None
# 표 순서로 확인한 입학연도 (학교, 표 순번)
#  보성고: 제목 없이 표가 1·2·3학년 순서로 셋이고 앞 두 표(2022 개정)의 내용이 완전히 같다
#  영등포여고: 2026 입학생 표 묶음의 3학년 표 머리글만 '2025'로 적힘(2025 입학생의 3학년 표는 앞에 따로 있음)
YEAR={('보성고등학교',0):2026,('보성고등학교',1):2026,('보성고등학교',2):2025,('보성고등학교',3):2025,('영등포여자고등학교',6):2026}
def cohort(x):
    m=re.findall(r'(20[12]\d)\s*(?:학년도?|년도?)?\s*(?:입학|신입|입학년도)',S(x)); return int(m[-1]) if m else None
def bygrade(pre,fn):
    """표 바로 앞 제목이 '2026학년도 1학년'처럼 현재 학년이면 입학연도로 바꾼다 (2026년의 1학년 = 2026 입학생)"""
    if '2026' not in fn+pre: return None
    x=S(pre)[-45:]; m=list(re.finditer(r'(?<![\d~,·-])([123])\s*학년(?!\s*[~,·-]?\s*[123]학년)(?![도별])',x))
    if not m or re.search('입학',x): return None
    k=m[-1]; tail=x[k.end():]
    return 2027-int(k[1]) if len(tail)<=22 and not re.search(r'[.。]|한다|한함|운영함',tail) else None
DBG=False
def pageyear(q,pg,memo={}):
    if not pg or not q.endswith('pdf'): return None
    if (q,pg) not in memo:
        import pymupdf
        x=S(pymupdf.open(q)[pg-1].get_text()); y={int(a) for a in re.findall(r'(20[12]\d)\s*(?:학년도?|년도?)?\s*(?:입학|신입)',x)}|{int(a) for a,b in re.findall(r'(20[12]\d)\s*\(\s*([123])\s*\)',x) if '입학' in x and int(a)==2027-int(b)}
        memo[q,pg]=y.pop() if len(y)==1 else None
    return memo[q,pg]
def cols(t,g,h,sem):
    lab={}
    for c in range(t.C):
        x=' '.join(dict.fromkeys(Q(t.cells[g[r][c]][2]) for r in range(max(0,h-3),h+2) if r<t.R and g[r][c]))
        lab[c]=x
    first=min(sem); o={}
    for c in range(first):
        x=lab[c]
        if re.search('과목유형|유형|^구분$|선택구분',x) and 'typ' not in o and '교과' not in x: o['typ']=c
        if re.search('운영학점|편성학점|운영|이수학점|편성',x) and '기준' not in x: o['cred']=c
        elif re.search('기준학점|기본학점|^학점$|기준',x) and 'cred' not in o: o['base']=c
    # 과목 칸 = 서로 다른 한글 글이 가장 많은 칸, 유형 칸 = 공통/일반/진로/융합이 가장 많은 칸
    cnt=collections.Counter(); ty=collections.Counter()
    for r in range(h+1,t.R):
        for c in range(first):
            k=g[r][c]
            if not k or k[0]!=r or k[1]!=c: continue
            x=Q(t.cells[k][2])
            if x in TYPE or x in('일반선택','진로선택','융합선택','공통과목'): ty[c]+=1
            elif re.search('[가-힣]',x): cnt[c]+=1
    if not cnt: return None
    o['sub']=cnt.most_common(1)[0][0]
    if ty: o['typ']=ty.most_common(1)[0][0]
    return o
SKIP=re.compile(r'^(소계|합계|계|총계|이수학점|학기별|교과|창의적체험|자율|동아리|봉사|진로활동|과목$|세부교과목|총이수|필수|편성|학년별|선택과목|과목수|누계|비고)|체험활동|학점계|이수학점|과목수|시수|소계|합계')
class _Take:
    A=re.compile(r'(?:택|선택)\s*[:：]?\s*(\d+)'); B=re.compile(r'(\d+)\s*(?:과목|개)?\s*(?:택|선택)')
    def search(s,x): return s.A.search(x) or s.B.search(x)
TAKE=_Take()
def area(x):
    x=Q(x)
    for k,v in (('국어','국어'),('수학','수학'),('영어','영어'),('한국사','사회'),('사회','사회'),('역사','사회'),('도덕','사회'),('과학','과학'),('체육','체육'),('예술','예술'),('음악','예술'),('미술','예술'),('정보','기술·가정/정보'),('기술','기술·가정/정보'),('가정','기술·가정/정보'),('외국어','제2외국어/한문'),('한문','제2외국어/한문'),('교양','교양')):
        if k in x: return v
    return None
def stitch(ts):
    """쪽을 넘어가는 표를 하나로 — 칸은 가로 위치로 맞추고, 경계에서 잘린 묶음 칸을 잇는다"""
    from grid import T
    t0=ts[0]; h=header(t0,t0.grid())
    if not t0.xs:                      # 한글 문서: 칸 수가 같을 때만 잇는다
        for t in ts: t.xs=list(range(t.C+1)); t.y=t.y or (0,1)
    if len(ts)==1 or not h: return t0
    hr,sem=h; o=cols(t0,t0.grid(),hr,sem)
    if not o: return t0
    cells={k:list(v) for k,v in t0.cells.items()}; geo={k:[v[0],list(v[1])] for k,v in (t0.geo or {}).items()}; R=t0.R; mid=[(t0.xs[c]+t0.xs[c+1])/2 for c in range(t0.C)]
    cuts=[]
    for t in ts[1:]:
        h2=header(t,t.grid()); s0=h2[0]+1 if h2 else 0
        new={}; ng={}; txs=t.xs
        if h2 and len(h2[1])==len(sem)==6:
            o2=cols(t,t.grid(),*h2); inv={v:k for k,v in h2[1].items()}
            if set(inv)==set(sem.values()) and o2:      # 쪽마다 칸 폭이 달라도 머리글(학기·과목·학점 칸)끼리 맞춘다
                pr=[(t.xs[inv[v]+d],t0.xs[k+d]) for k,v in sem.items() for d in(0,1)]+[(t.xs[o2[n]+d],t0.xs[o[n]+d]) for n in o if n in o2 for d in(0,1)]
                pr=sorted(set(pr)); A=[a for a,_ in pr]; B=[b for _,b in pr]
                if B==sorted(B):
                    def warp(x):
                        if x<=A[0]: return x-A[0]+B[0]
                        for a,a2,b,b2 in zip(A,A[1:],B,B[1:]):
                            if x<=a2: return b+(b2-b)*(x-a)/(a2-a) if a2>a else b2
                        return x-A[-1]+B[-1]
                    txs=[warp(x) for x in t.xs]
        elif not h2 and t.page:       # 머리글 없는 다음 쪽: 표 폭이 같은데 여백만 다르면 왼쪽 끝을 맞춘다
            w0,w1=t0.xs[-1]-t0.xs[0],t.xs[-1]-t.xs[0]
            if abs(w0-w1)<w0*.012: txs=[x+t0.xs[0]-t.xs[0] for x in t.xs]
        cuts.append(R)
        for (r,c),(rs,cs,x) in t.cells.items():
            if r+rs<=s0: continue
            a,b=txs[c],txs[min(c+cs,t.C)]; cc=[i for i,m in enumerate(mid) if a<=m<=b]
            if not cc: continue
            r1=max(r,s0); k=(R+r1-s0,cc[0])
            if k in new and not x: continue
            if r<s0 and re.fullmatch('[12]학기',Q(x)): x=''          # 머리글 '2학기' 칸이 아래 빈 묶음 칸과 붙어 읽힌 경우
            new[k]=[rs-(r1-r),len(cc),x]
            if t.geo: ng[k]=t.geo[(r,c)]
        own=lambda D,r,c: next((k for k,(rs,cs,_) in D.items() if k[0]<=r<k[0]+rs and k[1]<=c<k[1]+cs),None)
        # 경계: 위쪽 마지막 줄 / 아래쪽 첫 줄의 학기 칸
        up={c:own(cells,R-1,c) for c in sem}; dn={c:own(new,R,c) for c in sem}
        tx=lambda D,k: S(D[k][2]) if k else ''
        upm=[c for c in sem if tx(cells,up[c])]; dnm=[c for c in sem if tx(new,dn[c])]
        for c in sem:
            u,d=up[c],dn[c]
            if not u or not d: continue
            a,b=tx(cells,u),tx(new,d)
            join=(TAKE.search(a) and not b and not dnm) or (TAKE.search(b) and not re.search(r'\d',b[:TAKE.search(b).start()].strip('( ')) and num(a)) or (TAKE.search(b) and not a and not upm) or (num(b) is None and b and '택' in b and num(a))
            if join: cells[u][0]=R-u[0]+new[d][0]; cells[u][2]=(a+' '+b).strip(); del new[d]
            if join and u in geo and d in ng: h=geo[u][0]; part=geo[u][2:] or ([geo[u][:2]] if not ng[d][1] else [ng[d][:2]] if not geo[u][1] else []); geo[u]=[h+ng[d][0],geo[u][1]+[h+y for y in ng[d][1]]]+part; del ng[d]
        geo.update(ng); cells.update(new); R+=t.R-s0
    z=T(t0.pre,R,t0.C,cells,t0.page,t0.xs,(t0.y[0],ts[-1].y[1])); z.geo=geo; z.cuts=cuts; return z
def parse(ts):
    """ts: 이어지는 표들(첫 표에 머리글). 반환 {cohort, rows, groups, fixed, totals, issues}"""
    ts0=ts; ts=[stitch(ts)]; t0=ts[0]; g0=t0.grid(); h=header(t0,g0)
    if not h: return None
    hr,sem=h; o=cols(t0,g0,hr,sem)
    if not o: return None
    for k in sorted(t0.cells):
        if k not in t0.cells or k[1] not in sem or k[0]<=hr: continue
        rs,cs,x=t0.cells[k]; m=TAKE.search(S(x)); d=t0.cells.get((k[0]+rs,k[1])); 
        if not d: continue
        m2=TAKE.search(S(d[2]))
        if (num(x) or ALT.match(Q(x))) and m2 and not re.search(r'\d',S(d[2])[:m2.start()]) and not re.search(r'\d',S(d[2])[m2.end():]): 
            t0.cells[k]=[rs+d[0],cs,x+' '+d[2]]; del t0.cells[(k[0]+rs,k[1])]; G=t0.geo or {}; b=(k[0]+rs,k[1])
            if k in G and b in G: h=G[k][0]; G=dict(G); G[k]=[h+G[b][0],G[k][1]+[h+y for y in G[b][1]]]; del G[b]; t0.geo=G
    g0=t0.grid()
    head=' '.join(v[2] for (r,c),v in sorted(t0.cells.items()) if r<=hr)
    co=cohort(head) or cohort(t0.pre)
    spare=[]; orph=[]; tail={}; fixed=[]; groups=[]; issues=[]; totals={}; last=None; carry={}
    hs=next((k[1] for k,v in t0.cells.items() if k[0]<=hr and re.fullmatch('과목(명)?|세부교과목',Q(v[2])) and v[1]>1 and k[1]<o['sub']<k[1]+v[1] and k[1]>o.get('typ',-1)),None)
    for ti,t in enumerate(ts):
        g=t.grid() if ti else g0; mp={c:c for c in range(t.C)}
        if ti and t.xs and t0.xs:   # 쪽이 바뀌면 칸 번호가 달라질 수 있어 가로 위치로 맞춘다
            mp={}
            for c in range(t0.C):
                mid=(t0.xs[c]+t0.xs[c+1])/2; mp[c]=next((i for i in range(t.C) if t.xs[i]<=mid<=t.xs[i+1]),None)
        start=hr+1
        if ti: h2=header(t,g); start=h2[0]+1 if h2 else 0
        at=lambda r,c: (g[r][mp[c]] if mp.get(c) is not None and mp[c]<t.C else None)
        val=lambda r,c: (lambda k: S(t.cells[k][2]) if k else '')(at(r,c))
        gid={}; pend=[]
        for r in range(start,t.R):
            kn=at(r,o['sub']); name=val(r,o['sub'])
            if name and hs is not None and kn and kn[0]==r:      # 과목 머리글이 여러 칸에 걸쳐 있으면 앞칸에 적힌 낱말까지 합친다
                pre=[val(r,c) for c in range(hs,o['sub']) if at(r,c) and at(r,c)[0]==r and at(r,c)[1]==mp.get(c) and t.cells[at(r,c)][1]==1]
                name=' '.join([x for x in pre if x]+[name])
            left=' '.join(val(r,c) for c in range(o['sub']+1))
            wide=kn and (t.cells[kn][1]>1 and kn[1]<mp[o['sub']])
            if not name or NOTE.search(Q(name)) or SKIP.search(Q(name)) or SKIP.search(Q(val(r,0))) and not kn or wide or not re.search('[가-힣]',name) or kn[0]!=r:
                if re.search('소계|합계|학기별|총|이수학점|계$',Q(left)):
                    v={}
                    for c,s in sem.items():
                        x=num(val(r,c)); 
                        if x: v[s]=v.get(s,0) if t.cells[at(r,c)][1]>1 and s in v else x
                    if len(v)>=4: totals[Q(left)[:24]]=v
                continue
            nm=re.sub(r'^[*※◆●○△▲☆★#]+|[*※◆●○△▲☆★#]+$|\(\s*(?:공동|신설|고시외|P)\s*\)$','',name).strip()
            ty=Q(val(r,o['typ'])) if 'typ' in o else ''; typ=next((v for k,v in TYPE.items() if ty.startswith(k)),None)
            tm=re.fullmatch(r'\s*(공통|일반|진로|융합)\s+([가-힣]+)\s*',val(r,o['typ'])) if 'typ' in o else None
            if tm and tm[2] not in('선택','과목','교과'): nm=tm[2]+' '+nm      # 긴 과목명의 첫 낱말이 유형 칸으로 넘어간 경우
            tk=re.fullmatch(r'\s*(공통|일반|진로|융합)([가-힣]+)\s*',val(r,o['typ'])) if 'typ' in o else None
            if tk and tk[2]=='독서' and nm=='토론과 글쓰기': nm='독서 토론과 글쓰기'      # '융합독서 | 토론과 글쓰기'
            ar=next((a for a in (area(val(r,c)) for c in range(o['sub']-1,-1,-1)) if a),None)
            cr=num(val(r,o['cred'])) if 'cred' in o else (num(val(r,o['base'])) if 'base' in o else None)
            rec={'subject':nm,'area':ar,'category':typ,'credits':cr}; hit=False
            for c,s in sorted(sem.items()):
                k=at(r,c)
                if not k: continue
                rs,cs,x=t.cells[k]; x=S(x); top=(ti,)+k; m=TAKE.search(x)
                blank=not x
                if CROSS.match(x): hit=True; continue      # [3] (택1) = 다른 학기와 바꿔 듣는 묶음(합계에 넣지 않음, 본 묶음은 다른 학기 칸에 있음)
                if m:
                    if top not in gid:
                        pre=x[:m.start()]; v=re.findall(r'\d+(?:\.\d+)?',pre) or re.findall(r'\d+(?:\.\d+)?',x[m.end():])
                        gid[top]=len(groups); groups.append({'n':int(m[1]),'credits':float(v[0]) if v else None,'sems':[],'options':[],'text':x,'geo':(t.geo or {}).get(k)})
                    q=groups[gid[top]]; hit=True
                    if s not in q['sems']: q['sems'].append(s)
                    if not q['options'] or q['options'][-1]['subject']!=nm: q['options'].append(rec)
                    carry[c]=gid[top]
                elif blank and ti and r-start<60 and k[0]<=start and rs>1 and c in carry and carry[c]<len(groups) and carry.get('t')!=ti:
                    q=groups[carry[c]]; hit=True          # 앞쪽에서 넘어온 묶음의 나머지 줄
                    if not q['options'] or q['options'][-1]['subject']!=nm: q['options'].append(rec)
                elif ALT.match(Q(x)): hit=True
                elif num(x) and (rs==1 or (k[0]==kn[0] and rs==t.cells[kn][0])):     # 과목 칸과 줄 수가 같으면 한 과목
                    fixed.append(dict(rec,sem=s,cr=num(x))); hit=True
                elif num(x) and rs>1:
                    issues.append(f'병합 칸 "{x}"에 택N이 없음: {nm} {s}'); hit=True
            if not hit:
                blk={at(r,c) for c in sem if at(r,c) and t.cells[at(r,c)][0]>t.cells[kn][0] and not S(t.cells[at(r,c)][2])}
                pend.append((r,rec,blk))
        prow={r for r,_,_ in pend}
        subs=[r for r in range(start,t.R) if at(r,o['sub']) and at(r,o['sub'])[0]==r and val(r,o['sub']) and at(r,o['sub'])[1]==mp[o['sub']] and (not 'cred' in o or num(val(r,o['cred'])))]
        lead=set(); r0,r1=(subs[0],subs[-1]) if subs else (None,None)
        tail={sem[c]:gid[(ti,)+at(r1,c)] for c in sem if subs and at(r1,c) and (ti,)+at(r1,c) in gid}
        for r,rec,blk in pend:
            q=None
            # 글자 없는 병합 칸: 같은 학기 칸에서 위·아래로 맞닿은 묶음(사이에는 똑같이 표시 없는 줄만)을 모두 찾고,
            # 과목 학점 = 묶음의 과목당 학점인 후보가 딱 하나일 때만 끊긴 조각으로 본다 (통과해도 원본과 눈으로 대조해야 함)
            if len(blk)==1 and rec['credits']:
                b=next(iter(blk)); cd=set()
                for rng in (range(r-1,start-1,-1),range(r+1,t.R)):
                    for u in rng:
                        k=g[u][b[1]]
                        if k and (ti,)+k in gid: cd.add(gid[(ti,)+k]); break
                        if u not in prow and at(u,o['sub']) and val(u,o['sub']) and not at(u,o['sub'])[1]<mp[o['sub']]: break
                ok=[x for x in cd if groups[x]['n'] and groups[x]['credits'] and abs(groups[x]['credits']/groups[x]['n']-rec['credits'])<.01]
                if len(ok)==1: q=groups[ok[0]]; q['geo']=None
            if q is not None: q['options'].append(rec); q['joined']=q.get('joined',0)+1
            else:
                issues.append(f"학기 표시가 없는 과목: {rec['subject']}")
                spare.append(rec)
                if len(blk)==1: b=next(iter(blk))
                if len(blk)==1 and r0 is not None and (b[0]<=r0 or b in lead):
                    lead|={b,(b[0]+t.cells[b][0],b[1])}      # 바로 아래에 이어지는 빈 병합 칸도 같은 처지
                    c=next((c for c in sem if mp[c]==next(iter(blk))[1]),None)
                    if c is not None: orph.append((sem[c],rec,issues[-1]))
                if DBG: print('   ',rec['subject'],rec['credits'],'줄',r,'빈칸',[(b,t.cells[b][:2]) for b in blk],'학기칸',{c:(at(r,c),t.cells[at(r,c)][0] if at(r,c) else None) for c in sem},'후보',cd if len(blk)==1 and rec['credits'] else None)
    # 위아래로 맞닿은 칸에 같은 글('15 (택5)')이 되풀이된 묶음 → 짝으로 표시해 두고 검사할 때 문서 합계로 판단
    ks=sorted(gid)
    for k in ks:
        rs=t0.cells[k[1:]][0] if len(ts)==1 and k[1:] in t0.cells else 0; b=(0,k[1]+rs,k[2])
        if rs and b in gid and gid[b]!=gid[k] and Q(groups[gid[b]]['text'])==Q(groups[gid[k]]['text']): groups[gid[b]]['dup']=1; groups[gid[k]]['dupnext']=groups[gid[b]]['id']=f'{co}/{t0.page}/{k}/{id(t0)}'
    return {'cohort':co,'head':S(head)[:120],'pre':S(t0.pre)[-120:],'fixed':fixed,'groups':groups,'totals':totals,'issues':issues,'orph':orph,'spare':spare,'tail':tail,'page':t0.page,'ocr':any(getattr(t,'ocr',False) for t in ts0)}
def chains(T):
    """머리글 있는 표 + 바로 이어지는(다음 쪽 꼭대기) 표를 묶는다"""
    out=[]
    for t in T:
        h=header(t,t.grid()); o=h and cols(t,t.grid(),*h); firsts=any(re.fullmatch('공통국어1?|공통수학1?|통합사회1?'+('|국어' if not o or k[1]==o['sub'] else ''),Q(v[2])) for k,v in t.cells.items())      # '국 어'는 교과(군) 이름일 수도 있어 과목 칸만 본다
        new=h and (firsts or cohort(' '.join(v[2] for (r,c),v in t.cells.items() if r<=h[0])) or not out or not t.page or t.page!=out[-1][-1].page+1 or (t.y and t.y[0]>.2) or out[-1][-1].y[1]<.75)
        if new: out.append([t])
        elif out and not t.page and not h and not t.xs and t.C==out[-1][0].C and t.R>=4 and TAKE.search(' '.join(S(v[2]) for v in t.cells.values())): out[-1].append(t)
        elif out and t.page and not h and t.page==out[-1][-1].page and 0<=t.y[0]-out[-1][-1].y[1]<.09 and min(abs((t.xs[-1]-t.xs[0])-(z.xs[-1]-z.xs[0])) for z in out[-1])<8 and TAKE.search(' '.join(S(v[2]) for v in t.cells.values())): out[-1].append(t)      # 안내 글로 끊긴 같은 쪽의 나머지 표
        elif out and t.page and t.page==out[-1][-1].page+1 and (not t.y or t.y[0]<.25) and out[-1][-1].y[1]>.7: out[-1].append(t)
    return out
def glue(u,p):
    """앞 조각 u 뒤에 다음 조각 p 를 붙인다"""
    p=cp(p); n=len(u['groups']); done=[]
    for s,rec,msg in p.get('orph',[]):
        i=u.get('tail',{}).get(s)
        q=u['groups'][i] if i is not None else None
        if q and q['n'] and q['credits'] and rec['credits'] and abs(q['credits']/q['n']-rec['credits'])<.01:
            q['options'].append(rec); q['joined']=q.get('joined',0)+1; q['geo']=None; p['issues'].remove(msg); done.append(s)
    for k in('fixed','groups','issues'): u[k]+=p[k]
    u['totals'].update({a+'#'+str(len(u['totals'])):b for a,b in p['totals'].items()})
    u['tail']={s:i+n for s,i in p.get('tail',{}).items()}
def hand(s,p):
    """원본 쪽 그림을 눈으로 확인해 바로잡은 칸 (선이 옅거나 글자 인식이 놓친 곳) — 검사는 그대로 거친다"""
    if (s,p['cohort'],p['page'])==('당곡고등학교',2026,8) and any('"4"에 택N이 없음: 통합사회1' in x for x in p['issues']):
        # 통합사회1·2 사이의 점선이 끊겨 두 줄이 한 칸으로 읽힘: 원본은 1학기 통합사회1(4), 2학기 통합사회2(4)
        p['issues']=[x for x in p['issues'] if '통합사회' not in x]
        p['fixed']+=[{'subject':f'통합사회{i}','area':'사회','category':'공통과목','credits':4.0,'sem':(1,i),'cr':4.0} for i in(1,2)]
    if (s,p['cohort'],p['page'])==('화곡고등학교',2026,4):
        # 5쪽이 그림이라 3학년 2학기 칸의 숫자를 놓침: 원본은 8(택2) 7과목 + 4(택1) 3과목
        q=next((q for q in p['groups'] if q['text'].startswith('(택2') and len(q['options'])==7),None); o=[x for x in p.get('orph',[])]
        N=['진로와 직업','논리와 사고','인간과 심리']; left=[x for x in p['issues'] if x.startswith('학기 표시가 없는 과목: ')]
        if q and [x.split(': ')[1] for x in left]==N:
            q.update(credits=8.0,text='8 (택2)'); p['issues']=[x for x in p['issues'] if x not in left]
            p['groups'].append({'n':1,'credits':4.0,'sems':[(3,2)],'text':'4 (택1)','geo':None,'options':[{'subject':n,'area':'교양','category':'일반선택' if n=='진로와 직업' else '진로선택','credits':4.0} for n in N]})
    if (s,p['cohort'],p['page'])==('숙명여자고등학교',2026,3) and [x for x in p['issues']]==['학기 표시가 없는 과목: 지구과학']:
        # 쪽마다 되풀이해 적힌 2-2 3(택1), 3-2 12(택4)는 각각 한 묶음, 지구과학은 2-1 9(택3)의 마지막 줄 (4~6쪽 그림으로 확인)
        o=next((r for r in p['spare'] if r['subject']=='지구과학'),None); G=p['groups']; t=[(q['sems'],Q(q['text']),q['options'][0]['subject'].replace(' ','')) for q in G]
        i=next((k for k,z in enumerate(t) if z[:2]==([(2,1)],'9(택3)')),None)
        if o and i is not None:
            G[i]['options'].append(o); G[i]['geo']=None; p['issues']=[]
            for sm,tx,a,b in (((2,2),'3(택1)','문학과영상','기하'),((3,2),'12(택4)','언어생활탐구',None)):
                ks=[k for k,q in enumerate(G) if q['sems']==[sm] and Q(q['text'])==tx]; A=next((k for k in ks if t[k][2]==a),None); B=next((k for k in ks if A is not None and k>A),None)
                if A is not None and B is not None: G[A]['options']+=G[B]['options']; G[A]['geo']=None; G[B]['gone']=1
            p['groups']=[q for q in G if not q.get('gone')]
    # 줄 사이 선이 끊겨 두 과목이 한 칸으로 읽힌 곳 (원본 그림으로 확인: 학점·유형이 같은 두 줄)
    A,B,C='일반선택','진로선택','융합선택'
    J={('동국대학교사범대학부속고등학교',2026):{'생명과학 지구과학':[('생명과학','과학',A),('지구과학','과학',A)],'중국어 일본어':[('중국어','제2외국어',A),('일본어','제2외국어',A)]},
       ('염광고등학교',2026):{'독서 토론과 글쓰기 인공지능 수학 세계 문화와 영어':[('독서 토론과 글쓰기','국어',C),('인공지능 수학','수학',B),('세계 문화와 영어','영어',C)]},
       ('대광고등학교',2025):{'진로 고급 대수 인공지능 수학':[('고급 대수','수학',B),('인공지능 수학','수학',B)]},
       ('창동고등학교',2026):{'사회와 문화 현대사회와 윤리 동아시아 역사 기행':[('사회와 문화','사회',A),('현대사회와 윤리','사회',A),('동아시아 역사 기행','사회',B)],'융합 심화 영어 독해와 작문 미디어 영어':[('심화 영어 독해와 작문','영어',B),('미디어 영어','영어',C)]}}.get((s,p['cohort']),{})
    if (s,p['cohort'])==('창동고등학교',2026):      # 원본: 음악 2, 미술 2 (모두 1학년 1학기)
        x=next((x for x in p['fixed'] if x['subject']=='일반 음악 미술' and x['cr']==22),None)
        if x: p['fixed'].remove(x); p['fixed']+=[dict(x,subject=n,credits=2.0,cr=2.0) for n in('음악','미술')]
        F={('융합 스포츠 생활1 스포츠 생활2',(3,1)):('스포츠 생활1','융합선택'),('융합 스포츠 생활1 스포츠 생활2',(3,2)):('스포츠 생활2','융합선택'),('일반 독서와 작문 화법과 언어',(2,2)):('독서와 작문','일반선택'),('일반 독서와 작문 화법과 언어',(3,1)):('화법과 언어','일반선택')}
        for x in p['fixed']:
            if (x['subject'],x['sem']) in F: x['subject'],x['category']=F[(x['subject'],x['sem'])]
    if (s,p['cohort'],p['page'])==('영신여자고등학교',2026,9):      # 원본: 2학년 교양 1(택1) 칸은 세 과목에 걸쳐 있다
        w='학기 표시가 없는 과목: 현대 사회와 종교'; g=[q for q in p['groups'] if q['sems'][0][0]==2 and [o['subject'] for o in q['options']]==['비판적 질문과 창의적 해결','고전으로 만나는 학문의 처음']]
        if w in p['issues'] and len(g)==2:
            p['issues'].remove(w)
            for q in g: q['options'].append({'subject':'현대 사회와 종교','area':'교양','category':B,'credits':1.0})
    for q in p['groups']: q['options']=[z for o in q['options'] for z in ([dict(o,subject=n,area=a,category=k,credits=3.0) for n,a,k in J[o['subject']]] if o['subject'] in J else [o])]
    if s=='혜성여자고등학교' and p['cohort'] in(2025,2026):      # 원본: 지구과학(과학·일반) 줄과 미술 이론(예술·진로) 줄
        for q in p['groups']:
            q['options']=[z for o in q['options'] for z in ([dict(o,subject='지구과학',area='과학',category='일반선택'),dict(o,subject='미술 이론',area='예술',category='진로선택')] if o['subject']=='미술 지구과학 이론' else [o])]
    for o in p['fixed']+[o for q in p['groups'] for o in q['options']]:      # 온라인학교 표시와 문서의 글자 오류
        o['subject']=re.sub(r'\s*\(온\)$','',o['subject']).replace('시스테\ud7e0','시스템').replace('시스테ퟠ','시스템').replace('세게','세계').replace('역사로 참구','역사로 탐구')
    if p['cohort']==2026:
        if s=='혜성여자고등학교':
            for o in [o for q in p['groups'] for o in q['options']]:
                if o['subject']=='현대 세계': o['subject']='역사로 탐구하는 현대 세계'      # 이웃 칸의 '역사로 탐구하는'
        if s=='광신고등학교':
            for z in [z for q in p['groups'] for z in q['options']]:
                if z['subject']=='탐구하는 현 융합역사로 대 세계': z.update(subject='역사로 탐구하는 현대 세계',category='융합선택')
        if s=='상명대학교사범대학부속여자고등학교':
            M={('공통수학1 공통수학2',(1,1)):'공통수학1',('공통수학1 공통수학2',(1,2)):'공통수학2',('확률과 통계 공통영어1 공통영어2',(1,1)):'공통영어1',('확률과 통계 공통영어1 공통영어2',(1,2)):'공통영어2',('확률과 통계 공통영어1 공통영어2',(3,1)):'확률과 통계'}
            for x in p['fixed']:
                n=M.get((x['subject'],x['sem']))
                if n: x.update(subject=n,area='수학' if '영어' not in n else '영어',category='일반선택' if '확률' in n else '공통과목')
def types(s,p,path):
    """유형 칸을 표로 읽지 못한 쪽에서, 같은 줄에 적힌 '일반·진로·융합' 글자를 그대로 가져온다 (원본과 대조한 학교만)"""
    if s!='배화여자고등학교' or p['cohort']!=2026: return
    import pymupdf
    d=pymupdf.open(path); M={}
    for n in range(p['page']-1,p['page']+1):
        w=d[n].get_text('words')
        for t in w:
            if t[4] in('일반','진로','융합'):
                nm=''.join(z[4] for z in sorted(w,key=lambda z:z[0]) if abs(z[1]-t[1])<4 and t[2]<z[0]<d[n].rect.width*.36)
                M[re.sub(r'\s','',nm)]=TYPE[t[4]]
    N={'미술실기II 3':'미술실기II','이해1 중국 언어와 역사의':'중국 언어와 역사의 이해1'}      # 원본 그림에서 확인한 이름과 유형(모두 진로)
    for q in p['groups']:
        for o in q['options']:
            o['subject']=N.get(o['subject'],o['subject'])
            if o['subject'] in('미술실기I','미술실기II','중국 언어와 역사의 이해1','미적분II'): o['category']='진로선택'
    for q in p['groups']:
        for o in q['options']: o['category']=o['category'] or M.get(re.sub(r'\s','',o['subject']))
def dups(p):
    """되풀이해 적힌 묶음: 따로 셀 때는 학기 합계와 안 맞고, 하나로 볼 때 맞으면 합친다"""
    tot=lambda s:sum(f['cr'] for f in p['fixed'] if f['sem']==s)+sum(q['credits'] or 0 for q in p['groups'] if q['sems']==[s])
    for A in list(p['groups']):
        B=next((q for q in p['groups'] if A.get('dupnext') and q.get('id')==A['dupnext'] and q is not A),None)
        if not B or A['sems']!=B['sems'] or len(A['sems'])!=1: continue
        s=A['sems'][0]; T=[v[s] for v in p['totals'].values() if v.get(s)]
        if any(abs(x-tot(s))<.01 for x in T) or not any(abs(x-tot(s)+(B['credits'] or 0))<.01 for x in T): continue
        A['options']+=B['options']; A['geo']=None; A['joined']=A.get('joined',0)+1; A['dupnext']=B.get('dupnext'); p['groups'].remove(B)
def check(p):
    """자동 검사 — 통과하면 [] """
    bad=list(p['issues'])
    if not p['groups']: return bad+['택N 묶음 없음']
    dups(p)
    load=collections.Counter()
    for f in p['fixed']: load[f['sem']]+=f['cr']
    for q in p['groups']:
        q['sems'].sort()
        if q.get('geo') and q['geo'][1]:      # 병합 칸의 글자는 가운데에 있어야 한다 → 아니면 칸 범위를 잘못 읽은 것
            mid=lambda z:(min(z[1])+max(z[1]))/2-z[0]/2
            q['off']=min([mid(q['geo'][:2])]+[mid(z) for z in q['geo'][2:]],key=abs)    # 쪽을 넘어간 칸은 글자가 있는 쪽 조각의 가운데도 인정
            if abs(q['off'])>OFF: bad.append(f"묶음 칸의 글자가 가운데에 있지 않음(칸 범위 불확실): {q['text']}")
        if len({s[0] for s in q['sems']})!=1: bad.append(f"묶음이 두 학년에 걸침: {q['text']}")
        if len(q['options'])<=q['n'] and len(q['options'])<q['n']: bad.append(f"과목 수({len(q['options'])})가 택{q['n']}보다 적음: {q['text']}")
        if not q['n']: bad.append('택0'); continue
        if re.search(r'택\s*\d+\s*[~∼-]\s*\d|\d\s*[~∼]\s*\d+\s*과목',q['text']): bad.append(f"고르는 수가 정해져 있지 않음: {q['text']}")
        if q['credits'] is None: bad.append(f"묶음 학점 없음: {q['text']}"); continue
        crs=[o['credits'] for o in q['options'] if o['credits']]
        per=q['credits']/q['n']; q['per']=per; ns=len(q['sems'])
        if crs:
            ok=sum(abs(c-per)<.01 for c in crs); half=sum(abs(c-2*per)<.01 for c in crs)
            q['span']='year' if half>ok else 'sem'
            lo,hi=sorted(crs)[:q['n']],sorted(crs)[-q['n']:]; mix=len(crs)>=q['n'] and any(sum(lo)*k-.01<=q['credits']<=sum(hi)*k+.01 for k in((.5,) if q['span']=='year' else (1,)))
            if max(ok,half)<len(crs)*.6 and not mix: bad.append(f"묶음 학점÷택N={per:g}이 과목 학점 {collections.Counter(crs).most_common(2)}과 다름")
        for s in q['sems']: load[s]+=q['credits']/(ns if ns>1 and q.get('span')=='sem' and False else 1)
    p['load']={f'{a}-{b}':v for (a,b),v in sorted(load.items())}
    want={(a,b) for a in(1,2,3) for b in(1,2)}
    if set(load)<want: bad.append(f'학점이 없는 학기 {sorted(want-set(load))}')
    tot=sum(load.values()); p['sum']=tot
    m=[v for v in p['totals'].values() if all(abs(v.get(s,0)-load[s])<.01 for s in want)]
    p['match_total']=bool(m); p['joined']=[q['text'] for q in p['groups'] if q.get('joined')]
    if p['joined'] and not m: bad.append('끊긴 묶음을 이었으나 문서 합계로 확인되지 않음')
    if not m and not (172<=tot<=184 and all(27<=load[s]<=32 for s in want)): bad.append(f"학기별 학점 합이 맞지 않음 {p['load']} 합 {tot:g}")
    return bad
def one(a):
    s,v=a; why=collections.Counter()
    c=[]
    for f,q in v['files']:
        if not os.path.exists(q+'.pkl'): continue
        TT,e=pickle.load(open(q+'.pkl','rb')); fn=cohort(f); path=q
        for var,T in (TT.items() if isinstance(TT,dict) else [('',TT)]):
          cs=[]
          for ch in chains(T):
              try: p=parse(ch)
              except Exception as x: p=None; why['예외 '+repr(x)[:60]]+=1
              if not p or len(p['fixed'])+sum(len(g['options']) for g in p['groups'])<6: continue
              p['file']=f; cs.append(p)
          # 학년별로 나뉜 표 잇기: 1학년이 든 표에서 시작해 1학년이 없는 다음 표들을 붙인다
          for i,p in enumerate(cs):
              if (s,i) in YEAR: p['cohort']=YEAR[s,i]
          raw=[cp(p) for p in cs]; U=[]
          for p in cs:
              g1={x['sem'][0] for x in p['fixed']}|{s[0] for q in p['groups'] for s in q['sems']}
              have=U and ({x['sem'] for x in U[-1]['fixed']} )
              if U and 1 not in g1 and (p['cohort'] in (None,U[-1]['cohort']) or U[-1]['cohort'] is None):
                  u=U[-1]
                  if len(u['groups'])<9 and not (u.get('whole')):
                      glue(u,p); continue
              p['whole']={1,2,3}<=g1 and not check(dict(p,issues=list(p['issues']))); U.append(p)
          # 순서가 섞였거나 셋 이상으로 나뉜 표: 가까운 조각을 붙여 모든 검사를 통과하는 조합이 하나뿐일 때만 인정
          gr=lambda p:{x['sem'] for x in p['fixed']}|{z for q in p['groups'] for z in q['sems']}
          okc={x['cohort'] or fn for x in U if not check(dict(x,issues=list(x['issues'])))}
          for i,p in enumerate(raw):
              if not {(1,1),(1,2)}<=gr(p) or not check(cp(p)): continue
              first=[k for k,x in enumerate(raw) if {(1,1),(1,2)}<=gr(x) and sum(z['cr'] for z in x['fixed'] if z['sem']==(1,1))>=12]
              same=lambda j,q: (q['cohort'] is not None and q['cohort']==p['cohort']) or (j>i and not any(i<k<=j for k in first))      # 다른 입학연도의 2·3학년 표가 붙지 않게
              near=[q for j,q in enumerate(raw) if j!=i and abs(j-i)<=3 and same(j,q) and not {(1,1),(1,2)}<=gr(q)-({(1,1),(1,2)} if sum(x['cr'] for x in q['fixed'] if x['sem']==(1,1))+sum(g['credits'] or 0 for g in q['groups'] if (1,1) in g['sems'])<12 else set()) and (q['cohort'] or p['cohort'])==p['cohort'] and len(q['groups'])<9]
              hit={}
              for n in (1,2):
                  for cb in itertools.combinations(near,n):
                      u=cp(p)
                      for q in cb:
                          glue(u,q)
                      if not check(cp(u)): hit[json.dumps([sorted(o['subject'] for o in g['options']) for g in u['groups']],ensure_ascii=False)]=u
                  if hit: break
              if len(hit)==1: u=next(iter(hit.values())); u['combo']=True; U.append(u)
          for p in U:
              if len(p['fixed'])+sum(len(g['options']) for g in p['groups'])<25: continue
              p['cohort']=p['cohort'] or bygrade(p['pre'],f) or pageyear(path,p['page']) or fn; p['var']=var; hand(s,p); types(s,p,path); p['bad']=check(p); c.append(p)
    return s,c,why
if __name__=='__main__':
    m=json.load(open(W+'/manifest.json')); stat=collections.Counter(); why=collections.Counter(); res={}
    from multiprocessing import Pool
    with Pool(4) as P: done=P.map(one,list(m.items()),chunksize=6)
    for s,c,w in done:
        v=m[s]; why+=w
        res[s]=c
        good=[p for p in c if not p['bad']]; k='표 없음' if not c else '통과' if any(p['cohort']==2026 for p in good) else '2025만 통과' if any(p['cohort']==2025 for p in good) else '연도 미상 통과' if any(p['cohort'] is None for p in good) else '2024만 통과' if good else '실패'
        stat[k]+=1
        if k=='실패':
            for x in {re.sub(r'[\d.]+|:.*|\{.*|\[.*','',b)[:34] for p in c for b in p['bad']}: why[x]+=1
        v['k']=k
    pickle.dump(res,open(W+'/res.pkl','wb')); json.dump({s:v['k'] for s,v in m.items()},open(W+'/stat.json','w'),ensure_ascii=False)
    print(stat); print(why.most_common(14))
