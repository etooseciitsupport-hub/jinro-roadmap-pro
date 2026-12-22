# PDF 표 — 쪽을 그려 '보이는 선'으로 칸을 나누고 글자는 PDF 원문에서 가져온다 (흰 칸 덮기·점선 대응)
import numpy as np, pymupdf
from ext import norm, vocab
Z=2.0
VAR={'a':(205,25,.86,2.0),'b':(250,9,.86,2.0),'c':(235,14,.72,3.0)}   # (어두움, 대비, 줄 덮임, 확대)
TH,CT,CV=VAR['a'][:3]
def use(v):
    global TH,CT,CV,Z
    TH,CT,CV,Z=VAR[v]
def close(a,ax,k):   # 점선 잇기
    d=a.copy()
    for i in range(1,k+1): d[(slice(i,None),slice(None)) if ax==0 else (slice(None),slice(i,None))]|=a[(slice(None,-i),slice(None)) if ax==0 else (slice(None),slice(None,-i))]
    e=d.copy()
    for i in range(1,k+1): e[(slice(None,-i),slice(None)) if ax==0 else (slice(None),slice(None,-i))]&=d[(slice(i,None),slice(None)) if ax==0 else (slice(None),slice(i,None))]
    return e
def runs(v,m):
    d=np.diff(np.concatenate(([0],v.astype(np.int8),[0]))); s=np.flatnonzero(d==1); e=np.flatnonzero(d==-1); return [(a,b) for a,b in zip(s,e) if b-a>=m]
def clus(a,g=3):
    o=[]
    for v in sorted(a):
        if o and v-o[-1][-1]<=g: o[-1].append(v)
        else: o.append([v])
    return [int(round(sum(x)/len(x))) for x in o]
def split(ws):   # 인식된 한 덩어리를 낱말로 나눠 글자 수 비율로 자리를 준다
    o=[]
    for a,b,c,d,t,cf in ws:
        n=max(1,len(t)); i=0
        for k in t.split(' '):
            if k: o.append((a+(c-a)*i/n,b,a+(c-a)*(i+len(k))/n,d,k))
            i+=len(k)+1
    return o
def page(pg,T,w=None):
    if w is None: pg.remove_rotation(); w=pg.get_text('words')
    if len(w)<30: return []
    px=pg.get_pixmap(matrix=pymupdf.Matrix(Z,Z),colorspace=pymupdf.csGRAY); im=np.frombuffer(px.samples,np.uint8).reshape(px.height,px.stride)[:,:px.width]
    # 옅은 배경색은 선이 아니다: 주변보다 뚜렷이 어두운 점만
    dark=im<TH; H,Wd=dark.shape
    sidev=np.zeros_like(dark); sidev[:,3:-3]=(im[:,3:-3].astype(int)+CT<im[:,:-6])|(im[:,3:-3].astype(int)+CT<im[:,6:])
    sideh=np.zeros_like(dark); sideh[3:-3]=(im[3:-3].astype(int)+CT<im[:-6])|(im[3:-3].astype(int)+CT<im[6:])
    V=close(dark&sidev,0,6); L=close(dark&sideh,1,6)
    seg=[(x,a,b) for x in np.flatnonzero(V.sum(0)>H*.04) for a,b in runs(V[:,x],int(H*.035))]
    if not seg: return []
    iv=[]
    for a,b in sorted((a,b) for x,a,b in seg):
        if iv and a<=iv[-1][1]+4: iv[-1][1]=max(iv[-1][1],b)
        else: iv.append([a,b])
    out=[]
    for a,b in iv:
        if b-a<H*.06: continue
        tot={}
        for x,p,q in seg:
            if p>=a-2 and q<=b+2: tot[x]=tot.get(x,0)+q-p
        xs=clus([x for x,n in tot.items() if n>=(b-a)*.12])
        if len(xs)<6: continue
        C=len(xs)-1; hl=[]; 
        lines=[set() for _ in range(C)]
        for c in range(C):
            x0,x1=xs[c]+3,xs[c+1]-3
            if x1-x0<4: continue
            cov=L[max(0,a-3):b+4,x0:x1].mean(1); lines[c]={int(y)+max(0,a-3) for y in np.flatnonzero(cov>CV)}; hl+=lines[c]
        ys=clus(hl)
        if len(ys)<6: continue
        R=len(ys)-1; has=lambda c,i: any(y in lines[c] for y in range(ys[i]-3,ys[i]+4))
        par={(r,c):(r,c) for r in range(R) for c in range(C)}
        def f(k):
            while par[k]!=k: par[k]=par[par[k]]; k=par[k]
            return k
        for r in range(R):
            for c in range(C):
                if r+1<R and xs[c+1]-xs[c]>9 and not has(c,r+1): par[f((r+1,c))]=f((r,c))
                if c+1<C:
                    y0,y1=ys[r]+2,ys[r+1]-1
                    if y1>y0 and V[y0:y1,max(0,xs[c+1]-3):xs[c+1]+4].any(1).mean()<.5: par[f((r,c+1))]=f((r,c))
        g={}
        for k in par: g.setdefault(f(k),[]).append(k)
        cells={}; own={}
        for ks in g.values():
            r0,c0=min(k[0] for k in ks),min(k[1] for k in ks); r1,c1=max(k[0] for k in ks),max(k[1] for k in ks); cells[(r0,c0)]=[r1-r0+1,c1-c0+1,'']
            for k in ks: own[k]=(r0,c0)
        bag={}
        for x in w:
            cx,cy=(x[0]+x[2])/2*Z,(x[1]+x[3])/2*Z
            if not(ys[0]<=cy<=ys[-1] and xs[0]<=cx<=xs[-1]): continue
            r=int(np.searchsorted(ys,cy))-1; c=int(np.searchsorted(xs,cx))-1; bag.setdefault(own[(min(max(r,0),R-1),min(max(c,0),C-1))],[]).append(x)
        for k,v in bag.items(): cells[k][2]=' '.join(x[4] for x in sorted(v,key=lambda x:(round((x[1]+x[3])/8),x[0])))
        pre=' '.join(x[4] for x in w if x[3]*Z<=ys[0]+3)[-170:]
        t=T(pre,R,C,cells,pg.number+1,[x/Z for x in xs],(ys[0]/H,ys[-1]/H))
        t.geo={k:[(ys[min(k[0]+v[0],R)]-ys[k[0]])/Z,[(x[1]+x[3])/2-ys[k[0]]/Z for x in bag.get(k,[])]] for k,v in cells.items()}
        out.append(t)
    return out
def pdf(p,T):
    import ocr
    out=[]; d=pymupdf.open(p)
    if len(d)>90: rng=range(90)
    else: rng=range(len(d))
    for i in rng:
        pg=d[i]; tx=pg.get_text(); w=None
        if len(tx.strip())<500 and (pg.get_images() or pg.get_drawings()):
            pg.remove_rotation(); w=split(ocr.words(p,i,pg)); tx=' '.join(x[4] for x in w)
        k=norm(tx)
        if sum(v in k for v in vocab)>=6:
            r=page(pg,T,w)
            for t in r: t.ocr=w is not None
            out+=r
    return out
