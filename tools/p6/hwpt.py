# 한글 문서 표를 칸 단위로 — HWP5(TABLE·LIST_HEADER 레코드), HWPX(XML)
import olefile, zlib, struct, zipfile, re
import xml.etree.ElementTree as ET
def recs(b):
    i=0
    while i+4<=len(b):
        h=struct.unpack_from('<I',b,i)[0]; i+=4; l=h>>20
        if l==4095: l=struct.unpack_from('<I',b,i)[0]; i+=4
        yield h&1023,(h>>10)&1023,b[i:i+l]; i+=l
def ptext(d):
    j=0; t=[]
    while j+1<len(d):
        c=d[j]|d[j+1]<<8
        if c in(0,10,13) or c>=24: t.append(chr(c) if c>=32 else ' '); j+=2
        else: j+=16
    return ''.join(t)
def hwp(p):
    """[(앞 글, rows, cols, {(r,c):(rowspan,colspan,text)})]"""
    o=olefile.OleFileIO(p); comp=o.openstream('FileHeader').read()[36]&1; out=[]
    for s in sorted((x for x in o.listdir() if x[0]=='BodyText'),key=lambda x:int(re.sub(r'\D','',x[1]))):
        b=o.openstream(s).read(); b=zlib.decompress(b,-15) if comp else b
        st=[]; before=[]
        for tag,lv,d in recs(b):
            while st and lv<=st[-1]['lv']-1: st.pop()
            if tag==77:
                r,c=struct.unpack_from('<HH',d,4); t={'lv':lv,'r':r,'c':c,'cells':{},'cur':None,'pre':' '.join(before[-6:])}; st.append(t); out.append(t)
            elif tag==72 and st and lv==st[-1]['lv'] and len(d)>=16:
                c,r,cs,rs=struct.unpack_from('<HHHH',d,8); st[-1]['cur']=(r,c); st[-1]['cells'][(r,c)]=[rs,cs,'']
            elif tag==67:
                x=ptext(d).strip()
                if st and st[-1]['cur'] is not None:
                    k=st[-1]['cells'][st[-1]['cur']]; k[2]=(k[2]+' '+x).strip()
                elif x: before.append(x)
    return [(t['pre'],t['r'],t['c'],t['cells']) for t in out]
def hwpx(p):
    z=zipfile.ZipFile(p); out=[]; L=lambda e:e.tag.rsplit('}',1)[-1]
    def own(e):  # 안쪽 표를 뺀 글
        t=''
        for c in e:
            if L(c)=='tbl': continue
            if L(c)=='t': t+=''.join(c.itertext())
            else: t+=own(c)
            if L(c)=='p': t+=' '
        return t
    for n in sorted((n for n in z.namelist() if re.search(r'section\d+\.xml$',n)),key=lambda n:int(re.findall(r'\d+',n)[-1])):
        before=[]
        def walk(e,intbl):
            for c in e:
                if L(c)=='p' and not intbl:
                    x=own(c).strip(); 
                    if x: before.append(x)
                if L(c)=='tbl':
                    cells={}
                    for tr in c:
                        if L(tr)!='tr': continue
                        for tc in tr:
                            if L(tc)!='tc': continue
                            a=next(x for x in tc if L(x)=='cellAddr').attrib; sp=next(x for x in tc if L(x)=='cellSpan').attrib
                            cells[(int(a['rowAddr']),int(a['colAddr']))]=[int(sp['rowSpan']),int(sp['colSpan']),own(tc).strip()]
                    out.append((' '.join(before[-6:]),int(c.attrib.get('rowCnt',0)),int(c.attrib.get('colCnt',0)),cells)); walk(c,True)
                else: walk(c,intbl)
        walk(ET.fromstring(z.read(n)),False)
    return out
if __name__=='__main__':
    import sys,glob
    from ext import vocab,norm
    for p in sys.argv[1:]:
        try: T=(hwp if p.endswith('.hwp') else hwpx)(p)
        except Exception as e: print(p,'ERR',repr(e)[:100]); continue
        T=[(sum(1 for v in t[3].values() if norm(v[2]) in vocab),t) for t in T]; T=[x for x in T if x[0]>=15]
        print('##',p[-24:],[(n,t[1],t[2],t[0][-50:]) for n,t in T])
        if T and '-v' in sys.argv[0:1]+[a for a in __import__('os').environ.get('V','').split()]:
            n,(pre,r,c,ce)=T[0]
            for i in range(min(r,40)): print('|'.join((ce[(i,j)][2][:12]+(f'<{ce[(i,j)][0]}x{ce[(i,j)][1]}>' if ce[(i,j)][0]*ce[(i,j)][1]>1 else '')) if (i,j) in ce else '.' for j in range(c)))
