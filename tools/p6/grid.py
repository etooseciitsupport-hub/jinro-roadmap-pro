# PDF·HWP·HWPX·XLSX 를 같은 모양의 표(칸 + 병합 범위)로 읽는다
import re, os, warnings; warnings.filterwarnings('ignore')
import pymupdf, openpyxl
from hwpt import hwp, hwpx
from ext import norm, vocab
pymupdf.TOOLS.mupdf_display_errors(False)
class T:
    xs=None; y=None; page=0; ocr=False; geo=None   # geo {(r,c):[높이,[글자 세로 위치]]}
    def __init__(s,pre,R,C,cells,page=0,xs=None,y=None): s.pre,s.R,s.C,s.cells,s.page,s.xs,s.y=pre,R,C,cells,page,xs,y   # cells {(r,c):[rs,cs,text]}
    def grid(s):
        g=[[None]*s.C for _ in range(s.R)]
        for (r,c),(rs,cs,t) in s.cells.items():
            for i in range(r,min(r+rs,s.R)):
                for j in range(c,min(c+cs,s.C)): g[i][j]=(r,c)
        return g
def pdf(p):
    out=[]; d=pymupdf.open(p)
    for pg in d:
        tx=pg.get_text()
        k=norm(tx)
        if sum(v in k for v in vocab)<6: continue
        for t in pg.find_tables().tables:
            if t.row_count<8 or t.col_count<5: continue
            ys=sorted({round(v,0) for c in t.cells for v in (c[1],c[3])}); xs=sorted({round(v,0) for c in t.cells for v in (c[0],c[2])})
            def red(a,e=2.5):
                o=[]
                for v in a:
                    if not o or v-o[-1]>e: o.append(v)
                return o
            ys,xs=red(ys),red(xs); ix=lambda a,v:min(range(len(a)),key=lambda i:abs(a[i]-v)); cells={}
            words=pg.get_text('words')
            for c in t.cells:
                r0,r1,c0,c1=ix(ys,c[1]),ix(ys,c[3]),ix(xs,c[0]),ix(xs,c[2])
                if r1<=r0 or c1<=c0: continue
                w=[x for x in words if c[0]-1<=(x[0]+x[2])/2<=c[2]+1 and c[1]-1<=(x[1]+x[3])/2<=c[3]+1]
                cells[(r0,c0)]=[r1-r0,c1-c0,' '.join(x[4] for x in sorted(w,key=lambda x:(round(x[1]/4),x[0])))]
            y0=t.bbox[1]; pre=' '.join(x[4] for x in words if x[3]<=y0+2)[-160:]
            out.append(T(pre,len(ys)-1,len(xs)-1,cells,pg.number+1,xs,(t.bbox[1]/pg.rect.height,t.bbox[3]/pg.rect.height)))
    return out
def xlsx(p):
    out=[]
    for ws in openpyxl.load_workbook(p,data_only=True):
        if ws.sheet_state!='visible': continue
        R,C=min(ws.max_row,300),min(ws.max_column,60); sp={}; cov=set()
        for m in ws.merged_cells.ranges:
            sp[(m.min_row-1,m.min_col-1)]=(m.max_row-m.min_row+1,m.max_col-m.min_col+1); cov|={(r,c) for r in range(m.min_row-1,m.max_row) for c in range(m.min_col-1,m.max_col)}
        cells={}
        for r in range(R):
            for c in range(C):
                if (r,c) in cov and (r,c) not in sp: continue
                v=ws.cell(r+1,c+1).value; rs,cs=sp.get((r,c),(1,1)); cells[(r,c)]=[rs,cs,'' if v is None else (str(int(v)) if isinstance(v,float) and v==int(v) else str(v))]
        out.append(T(ws.title,R,C,cells))
    return out
def tables(p):
    e=p.rsplit('.',1)[-1]
    if e=='pdf': import pdfv; return {v:(pdfv.use(v),pdfv.pdf(p,T))[1] for v in pdfv.VAR}
    if e in('hwp','hwpx'): return [T(a,r,c,x) for a,r,c,x in (hwp if e=='hwp' else hwpx)(p)]
    if e=='xlsx': return xlsx(p)
    return []
