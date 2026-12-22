# 내려받은 문서의 표를 미리 읽어 저장 — 변환 규칙을 고칠 때마다 원본을 다시 읽지 않기 위함
import os,sys,pickle,glob
from multiprocessing import Pool
W=os.path.dirname(os.path.abspath(__file__))
def one(p):
    q=p+'.pkl'
    if os.path.exists(q): return
    from grid import tables
    try: t=tables(p); e=None
    except Exception as x: t=[]; e=repr(x)[:120]
    pickle.dump((t,e),open(q,'wb')); return p,len(t),e
if __name__=='__main__':
    ps=[p for p in glob.glob(W+'/seoul/*') if p.rsplit('.',1)[-1] in('pdf','hwp','hwpx','xlsx')]
    with Pool(8) as P: r=[x for x in P.imap_unordered(one,ps) if x]
    print('읽음',len(r),'오류',[x for x in r if x[2]][:12])
