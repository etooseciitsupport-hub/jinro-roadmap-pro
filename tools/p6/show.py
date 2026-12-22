# 읽은 표를 칸 모양 그대로 화면에 찍어 눈으로 확인
import sys,pickle,json,re,os
from ext import norm,vocab
m=json.load(open('manifest.json')) if os.path.exists('manifest.json') else {}
name={os.path.basename(q):(s,f) for s,v in m.items() for f,q in v['files'] if q}
def show(p,mx=70,w=11):
    t,e=pickle.load(open(p+'.pkl','rb')); print('####',name.get(os.path.basename(p),p),e)
    for i,x in enumerate(t):
        n=sum(norm(v[2]) in vocab for v in x.cells.values())
        if n<8: continue
        print('--표',i,x.R,x.C,'쪽',x.page,n,'|',x.pre[-70:])
        for r in range(min(x.R,mx)):
            print('|'.join((re.sub(r'\s+',' ',x.cells[(r,c)][2])[:w]+(f'<{x.cells[(r,c)][0]}x{x.cells[(r,c)][1]}>' if x.cells[(r,c)][0]*x.cells[(r,c)][1]>1 else '')) if (r,c) in x.cells else '.' for c in range(x.C)))
        mx=26
if __name__=='__main__': [show(p) for p in sys.argv[1:]]
