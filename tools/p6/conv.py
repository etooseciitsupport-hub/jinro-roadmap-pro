# 배당표(칸) → 입학연도·학년·학기·묶음(택N)·학점. 추정으로 채우지 않고, 맞지 않으면 문제 목록에 남긴다
import re, pickle, json, os, sys, collections, unicodedata
W=os.path.dirname(os.path.abspath(__file__))
S=lambda s: re.sub(r'\s+',' ',unicodedata.normalize('NFKC',s or '').replace('･','·').replace('∙','·').replace('‧','·').replace('・','·')).strip()
Q=lambda s: re.sub(r'[\s·]','',S(s))
num=lambda s: (lambda m: float(m.group()) if m else None)(re.fullmatch(r'\d+(\.\d+)?',Q(s)))
OFF=14   # 허용 오차(pt) — 과목 한 줄 높이 안팎
ALT=re.compile(r'^[\[(<〔]\d[\])>〕]$')   # [3] = 다른 학기와 바꿔 듣는 표시(합계에 넣지 않음)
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
def cohort(x):
    m=re.findall(r'(20[12]\d)\s*(?:학년도?|년도?)?\s*(?:입학|신입|입학년도)',S(x)); return int(m[-1]) if m else None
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
SKIP=re.compile(r'^(소계|합계|계|총계|이수학점|학기별|교과|창의적|자율|동아리|봉사|진로활동|과목$|세부교과목|총이수|필수|편성|학년별|선택과목|과목수|누계|비고)|체험활동|학점계|이수학점|과목수|시수|소계|합계')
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
    if len(ts)==1 or not h: return t0
    hr,sem=h; o=cols(t0,t0.grid(),hr,sem)
    if not o: return t0
    cells={k:list(v) for k,v in t0.cells.items()}; geo={k:[v[0],list(v[1])] for k,v in (t0.geo or {}).items()}; R=t0.R; mid=[(t0.xs[c]+t0.xs[c+1])/2 for c in range(t0.C)]
    for t in ts[1:]:
        h2=header(t,t.grid()); s0=h2[0]+1 if h2 else 0
        new={}; ng={}
        for (r,c),(rs,cs,x) in t.cells.items():
            if r+rs<=s0: continue
            a,b=t.xs[c],t.xs[min(c+cs,t.C)]; cc=[i for i,m in enumerate(mid) if a<=m<=b]
            if not cc: continue
            r1=max(r,s0); k=(R+r1-s0,cc[0])
            if k in new and not x: continue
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
    z=T(t0.pre,R,t0.C,cells,t0.page,t0.xs,(t0.y[0],ts[-1].y[1])); z.geo=geo; return z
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
        if num(x) and m2 and not re.search(r'\d',S(d[2])[:m2.start()]) and not re.search(r'\d',S(d[2])[m2.end():]): 
            t0.cells[k]=[rs+d[0],cs,x+' '+d[2]]; del t0.cells[(k[0]+rs,k[1])]; G=t0.geo or {}; b=(k[0]+rs,k[1])
            if k in G and b in G: h=G[k][0]; G=dict(G); G[k]=[h+G[b][0],G[k][1]+[h+y for y in G[b][1]]]; del G[b]; t0.geo=G
    g0=t0.grid()
    head=' '.join(v[2] for (r,c),v in sorted(t0.cells.items()) if r<=hr)
    co=cohort(head) or cohort(t0.pre)
    fixed=[]; groups=[]; issues=[]; totals={}; last=None; carry={}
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
            left=' '.join(val(r,c) for c in range(o['sub']+1))
            wide=kn and (t.cells[kn][1]>1 and kn[1]<mp[o['sub']])
            if not name or SKIP.search(Q(name)) or SKIP.search(Q(val(r,0))) and not kn or wide or not re.search('[가-힣]',name) or kn[0]!=r:
                if re.search('소계|합계|학기별|총|이수학점|계$',Q(left)):
                    v={}
                    for c,s in sem.items():
                        x=num(val(r,c)); 
                        if x: v[s]=v.get(s,0) if t.cells[at(r,c)][1]>1 and s in v else x
                    if len(v)>=4: totals[Q(left)[:24]]=v
                continue
            nm=re.sub(r'^[*※◆●○△▲☆★#]+|[*※◆●○△▲☆★#]+$|\(\s*(?:공동|신설|고시외|P)\s*\)$','',name).strip()
            ty=Q(val(r,o['typ'])) if 'typ' in o else ''; typ=next((v for k,v in TYPE.items() if ty.startswith(k)),None)
            ar=next((a for a in (area(val(r,c)) for c in range(o['sub']-1,-1,-1)) if a),None)
            cr=num(val(r,o['cred'])) if 'cred' in o else (num(val(r,o['base'])) if 'base' in o else None)
            rec={'subject':nm,'area':ar,'category':typ,'credits':cr}; hit=False
            for c,s in sorted(sem.items()):
                k=at(r,c)
                if not k: continue
                rs,cs,x=t.cells[k]; x=S(x); top=(ti,)+k; m=TAKE.search(x)
                blank=not x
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
                elif num(x) and rs==1:
                    fixed.append(dict(rec,sem=s,cr=num(x))); hit=True
                elif num(x) and rs>1:
                    issues.append(f'병합 칸 "{x}"에 택N이 없음: {nm} {s}'); hit=True
            if not hit:
                blk={at(r,c) for c in sem if at(r,c) and t.cells[at(r,c)][0]>1 and not S(t.cells[at(r,c)][2])}
                pend.append((r,rec,blk))
        for r,rec,blk in pend:
            q=None
            if False:      # (쓰지 않음: 추정이 됨)  빈 병합 칸이 한 곳뿐 → 바로 위(없으면 아래)에 붙은 같은 학기 묶음의 이어진 부분
                b=next(iter(blk)); up=g[b[0]-1][b[1]] if b[0] else None; e=b[0]+t.cells[b][0]; dn=g[e][b[1]] if e<t.R else None
                for k in (up,dn):
                    if k and (ti,)+k in gid: q=groups[gid[(ti,)+k]]; break
            if q is not None: q['options'].append(rec); q['joined']=q.get('joined',0)+1
            else: issues.append(f"학기 표시가 없는 과목: {rec['subject']}")
    return {'cohort':co,'head':S(head)[:120],'pre':S(t0.pre)[-120:],'fixed':fixed,'groups':groups,'totals':totals,'issues':issues,'page':t0.page,'ocr':any(getattr(t,'ocr',False) for t in ts0)}
def chains(T):
    """머리글 있는 표 + 바로 이어지는(다음 쪽 꼭대기) 표를 묶는다"""
    out=[]
    for t in T:
        h=header(t,t.grid()); firsts=any(re.fullmatch('공통국어1?|공통수학1?|국어|통합사회1?',Q(v[2])) for v in t.cells.values())
        new=h and (firsts or cohort(' '.join(v[2] for (r,c),v in t.cells.items() if r<=h[0])) or not out or not t.page or t.page!=out[-1][-1].page+1 or (t.y and t.y[0]>.2) or out[-1][-1].y[1]<.75)
        if new: out.append([t])
        elif out and t.page and t.page==out[-1][-1].page+1 and (not t.y or t.y[0]<.25) and out[-1][-1].y[1]>.7: out[-1].append(t)
    return out
def check(p):
    """자동 검사 — 통과하면 [] """
    bad=list(p['issues'])
    if not p['groups']: return bad+['택N 묶음 없음']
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
    p['match_total']=bool(m)
    if not m and not (172<=tot<=184 and all(27<=load[s]<=32 for s in want)): bad.append(f"학기별 학점 합이 맞지 않음 {p['load']} 합 {tot:g}")
    return bad
if __name__=='__main__':
    m=json.load(open(W+'/manifest.json')); stat=collections.Counter(); why=collections.Counter(); res={}
    for s,v in m.items():
        c=[]
        for f,q in v['files']:
            if not os.path.exists(q+'.pkl'): continue
            TT,e=pickle.load(open(q+'.pkl','rb')); fn=cohort(f)
            for var,T in (TT.items() if isinstance(TT,dict) else [('',TT)]):
              cs=[]
              for ch in chains(T):
                  try: p=parse(ch)
                  except Exception as x: p=None; why['예외 '+repr(x)[:60]]+=1
                  if not p or len(p['fixed'])+sum(len(g['options']) for g in p['groups'])<6: continue
                  p['file']=f; cs.append(p)
              # 학년별로 나뉜 표 잇기: 1학년이 든 표에서 시작해 1학년이 없는 다음 표들을 붙인다
              U=[]
              for p in cs:
                  g1={x['sem'][0] for x in p['fixed']}|{s[0] for q in p['groups'] for s in q['sems']}
                  have=U and ({x['sem'] for x in U[-1]['fixed']} )
                  if U and 1 not in g1 and (p['cohort'] in (None,U[-1]['cohort']) or U[-1]['cohort'] is None):
                      u=U[-1]
                      if len(u['groups'])<9 and not (u.get('whole')):
                          for k in('fixed','groups','issues'): u[k]+=p[k]
                          u['totals'].update({a+'#':b for a,b in p['totals'].items()}); continue
                  p['whole']={1,2,3}<=g1 and not check(dict(p,issues=list(p['issues']))); U.append(p)
              for p in U:
                  if len(p['fixed'])+sum(len(g['options']) for g in p['groups'])<25: continue
                  p['cohort']=p['cohort'] or fn; p['var']=var; p['bad']=check(p); c.append(p)
        res[s]=c
        good=[p for p in c if not p['bad']]; k='표 없음' if not c else '통과' if any(p['cohort']==2026 for p in good) else '2025만 통과' if any(p['cohort']==2025 for p in good) else '연도 미상 통과' if any(p['cohort'] is None for p in good) else '2024만 통과' if good else '실패'
        stat[k]+=1
        if k=='실패':
            for x in {re.sub(r'[\d.]+|:.*|\{.*|\[.*','',b)[:34] for p in c for b in p['bad']}: why[x]+=1
        v['k']=k
    pickle.dump(res,open(W+'/res.pkl','wb')); json.dump({s:v['k'] for s,v in m.items()},open(W+'/stat.json','w'),ensure_ascii=False)
    print(stat); print(why.most_common(14))
